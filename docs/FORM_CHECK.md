# Form Check

Status: **implemented** (sections 1 to 14 are the design, checked against the repo as of `1160bc00`;
section 15 says what was built, how it was verified and what is still open). Where the two differ, section 15 wins.

Form Check films or picks a video of a set, tracks the body **on the device**, scores each rep
against checks for the exercise's movement pattern, and keeps only the numbers on the set. The
AI Coach turns the numbers into a short report. No video, no landmarks and no images ever leave the
device.

## 1. What already exists (and what it means for us)

| Finding | Consequence |
|---|---|
| A module **Form videos** (`id: 'videos'`) already films a set and keeps the *video* on `set.media` (`lib/set-videos.js`, `components/SetVideo.jsx`). The Coach, MCP and exports are deliberately blind to it. | Form Check is a **separate module** (`id: 'formcheck'`, title "Form check") so "keep my videos" and "analyse my form" can be on independently. It reuses the same filming idea (a `<input type=file accept=video/* capture>`; no `getUserMedia`) but never stores the file. If both are on, the results screen offers "Also keep the video" which hands the same `File` to the existing `attachSetVideo`. |
| `lib/modules.js`: **a missing key means on**. | New modules need a "default off" notion, otherwise every existing install gets it. Add `defaultOff: true` on the module entry and make `isOn` return false when no explicit choice exists. The presets list the modules they turn on; `Everything` uses `MODULE_IDS` (see Decision 2). |
| Exercises: `catalogue/exercises/<id>.json` has `name`, `bodyPart`, `equipment`, `target`, `secondaryMuscles`, `category`. **922 of 6,554 files are variants** (`{ id, variantOf }`, no name). Custom exercises live in `S.customEx`. | Pattern mapping must resolve `variantOf` first and handle custom exercises (they carry their own target/equipment fields). |
| Sets are `SetRow` objects in `S.workouts[].entries[].sets[]` (`types/model.ts`), synced as part of the profile document and included in the backup/export. | Storing the result **on the set row** (`set.fc`) gives sync, merge, backup and JSON export for free, exactly like `set.media`. No new server store. |
| Coach jobs: `api/coach/routes.js` (`POST /api/coach/debrief` etc.), kinds in `api/coach/core/payload.js` `TASKS`, prompts in `api/coach/prompts/*.md` compiled to `core/prompts.js` by `scripts/build-coach-assets.mjs`, schemas in `core/schemas.js`, validators in `core/validate.js`, the loop in `core/pipeline.js`. The phone runs the same core via `lib/coach-local.js`. | Form Check report is a new job kind `formcheck`, going through the same pipeline, validator and single repair round, on server and phone. |
| `payload.js` is an **allowlist** with a consent screen generated from its categories. Rule 4 of `prompts/common.md`: the Coach does not set day-to-day loads, the progression engine does. | New category `formchecks` (numbers only) on the consent list. The "load call" must be advisory and constrained by the engine (section 7). |
| MCP: tools are arrays in `mcp/src/*-tools.js` concatenated in `server.js` `ALL_TOOLS`; read tools read the profile from `DATA_DIR` through `state.js`; tests in `mcp/test/`. | New `mcp/src/formcheck-tools.js`, read-only, tested like `bodyweight-tools.test.js`. |
| `web/Dockerfile` CSP: `script-src 'self' 'sha256-…'` (no `'wasm-unsafe-eval'`), `worker-src 'self'`, `connect-src 'self' https: http:`. | **WebAssembly will be blocked in the web build** until `'wasm-unsafe-eval'` is added to `script-src` (Dockerfile ENV and any copy in `web/nginx.conf.template`/helm/kubernetes/Nix). `worker-src 'self'` is fine if the worker is a bundled file, not a `blob:` worker. |
| Service worker `public/sw.js` caches the shell and lazy chunks (`scripts/sw-stamp.mjs lazyAssets`); `check-mobile-bundle.mjs` and `bundle-size.mjs` guard bundle size. | WASM and model files must **not** be precached. They load on first use into a cache of their own, and need exemptions or a separate folder in the size checks. |
| There is **no height field** in the profile (grep: none in `useStore.js`, `measurements.js`, `levels.js`). | Height must be added, as `S.heightCm` (Body module's profile area), synced per key (`lib/sync-merge` PER_KEY and `api/sync-stamps.js`, parity test). Asked once, in the Form Check sheet, if missing. |
| CONTRIBUTING: dependency-light; new deps "a hard sell". | `@mediapipe/tasks-vision` (Apache-2.0, AGPL-compatible) is the one new frontend dependency, loaded **only inside the worker**, lazily. `api/` gets none. |
| Locales: 28 packs in `frontend/src/locales/`, keyed by the English string; `check-locales.mjs` and `check-source-strings.mjs --strict` are CI gates. pt-BR inherits from pt. | All new `t()` strings go into every pack. Cue "keys" are therefore the English cue sentences inside `t()`. This is a lot of strings (section 9); budget for it. |

## 2. Architecture

```
file/camera ──> FormCheckSheet (UI) ──> pose worker ──> landmarks[frame][33]  (memory only)
                                             │
                          lib/form/*  (pure, tested on JSON fixtures)
   calibrate → smooth → reps → phases → checks (data) → score → view detect
                                             │
                             FormCheck record (numbers only)
                          ┌──────────────────┴───────────────┐
              set.fc on the logged set (synced)      Coach job `formcheck` (numbers only)
                                                              │ report JSON (validated)
                                                      set.fc.report, rendered in app
```

Only the **record** (a few KB) is persisted. The `File`/`Blob`, the object URL and the landmark
arrays live in component memory for the length of the results screen, then are dropped.

### Files (new unless marked)

Frontend `frontend/src/`:

- `lib/form/` (all pure; each with `*.test.js`, TS where the repo's rule says new files are TS; decide per file, default `.ts`):
  - `landmarks.ts`: indices (`NOSE=0 … RIGHT_HEEL=30, RIGHT_FOOT_INDEX=32`), visibility helpers.
  - `calibrate.ts`: px→cm from height.
  - `smooth.ts`: One-Euro or Savitzky-Golay filter over each landmark track, gap fill by visibility.
  - `signals.ts`: derived series (joint angles, hip/knee/shoulder heights, torso lean, elbow angle, bar/hand path, hip drift) as named functions the pattern data refers to by name.
  - `reps.ts`: peak/valley detection with hysteresis on a pattern's main signal; rejects partial wobble, returns `{start, bottom, end}` frame indexes.
  - `phases.ts`: eccentric / bottom / concentric / top from the main signal's slope, with times in seconds.
  - `patterns/*.ts`: one **data** file per pattern (section 4) plus `patterns/index.ts` registry.
  - `exercise-pattern.ts`: exercise → pattern (section 3).
  - `engine.ts`: runs a pattern's checks over a rep, applies weights, universal checks, per-set aggregation, score.
  - `view.ts`: camera angle detection (side / front / 45°) from shoulder and hip width vs depth cue.
  - `record.ts`: builds/normalises the persisted record, size caps, version.
  - `trend.ts`: compares to previous records of the same exercise (also used by MCP).
  - `local-report.ts`: no-Coach fallback: top cue, faults ranked.
  - `fixtures/*.json`: recorded landmark sequences (+ `fixtures/README.md`: how they were recorded).
- `lib/pose/worker.ts` (module worker), `lib/pose/client.ts` (promise API, progress, cancel, fps), `lib/pose/assets.ts` (paths, model choice "Best"/"Faster").
- `components/FormCheck/`: `FormCheckSheet.jsx` (hint → pick → progress → results), `Replay.jsx` (canvas skeleton over `<video>`), `SignalChart.jsx`, `RepStrip.jsx`, `ChecksList.jsx`, `ReportCard.jsx`.
- Touched: `lib/modules.js`, `lib/modules-copy.js`, `views/Workout.jsx` (button in each exercise block and `⋯` menu, next to the existing film button), the history/workout detail in `sheets.jsx`, `views/settings-pages.js` (module search words), `lib/sync-merge*` + `api/sync-stamps.js` (height), `lib/history.js` `NOT_COPIED` (a copied set must not copy its form check), `lib/coach-local.js`.
- Test harness page for phase 2: `frontend/pose-spike.html` (dev only, not in the production build).

API `api/`:
- `coach/prompts/formcheck.md`, `coach/core/schemas.js` (`FORMCHECK_SCHEMA`), `coach/core/validate.js` (`validateFormCheck`), `coach/core/payload.js` (kind `formcheck`, category `formchecks`), `coach/core/categories.js`, `coach/routes.js` (`POST /api/coach/formcheck`), `coach/jobs.js` kind handling, `openapi.yaml`.

MCP `mcp/src/formcheck-tools.js`, wired in `server.js`; `mcp/README.md`; `mcp/test/formcheck-tools.test.js`.

Build/deploy: `scripts/fetch-pose-assets.mjs` (downloads and verifies by sha256), `web/Dockerfile` (CSP + copy assets), `frontend/vite.config.js` (worker + asset folder), `frontend/scripts/sw-stamp.mjs` / bundle checks (exemptions), Helm/Kubernetes/Nix CSP copies, `docs/MODULES.md`, `docs/AI_COACH.md`, `docs/MOBILE.md`, `docs/README.md`, `README.md`, `CHANGELOG.md` (phase 7, at release as the repo asks).

## 3. Exercise → pattern

Two layers, both pure and tested (`exercise-pattern.ts`):

1. **Override table** (`id → { pattern, side?, view? }`) for the lifts that matter and for anything the rules get wrong. Seeded with the common compound and isolation lifts.
2. **Rules** over the resolved exercise (follow `variantOf`; custom exercises use their own fields): normalised lowercase `name` (English) plus `target`, `bodyPart`, `equipment`, `category`. Ordered rules, first match wins, e.g.
   - `/squat/` (not `/split|bulgarian|pistol|jump/`) → `squat`; `/lunge|split squat|step-?up|pistol/` → `lunge`
   - `/deadlift|good morning|hip thrust|glute bridge|romanian|rack pull/` → `hinge`
   - `/\brow\b/` with `bodyPart: back` → `hpull`; `/pull-?up|chin-?up|pull-?down|pulldown/` → `vpull`
   - `/bench press|push-?up|chest press|dip|fly/` (target pectorals/triceps) → `hpush`; `/overhead|shoulder press|military|push press/` → `vpush`
   - `target` in biceps/triceps/side delts/rear delts + `/curl|extension|raise|kickback|pushdown/` → `arm`
   - otherwise `null`: universal checks only (machines, carries, cardio, stretching, yoga, etc.). `category` in `cardio|stretching|yoga|mobility|pilates|rehab` is `unsupported` outright.
3. A **coverage test** loads the whole catalogue and snapshots counts per pattern, plus a list of 40-60 named exercises that must map to a given pattern. Any rule change that moves a counted bucket must be reviewed. That test, not the exercise count, is how we trust 5,600+ exercises.

Machines (`equipment` leverage machine, cable stack, smith) still get a pattern when the movement is the same, but with a `lowConfidence` flag and fewer checks (no bar-path vs mid-foot).

## 4. Checks are data

A pattern is an object, no branches:

```ts
{
  id: 'arm',
  view: { best: 'side', ok: ['45'], hintKey: 'Put the phone at your side, hip height, 2 m away' },
  mainSignal: 'elbowAngleMean',           // what rep detection runs on
  repShape: 'valley-first' | 'peak-first',
  phases: { ecc: {...}, concentric: {...}, targets: { eccSec: [2, 4], conSec: [1, 2] } },
  checks: [
    { id: 'elbow-pinned', signal: 'elbowDriftCm', agg: 'max', op: '<=',
      warn: 4, fail: 8, weight: 20, cue: 'Keep your elbow tucked at your side' },
    { id: 'torso-swing', signal: 'torsoLeanRangeDeg', agg: 'max', op: '<=', warn: 8, fail: 15, weight: 25, cue: '…' },
    { id: 'rom-bottom', signal: 'elbowAngleMax', agg: 'min', op: '>=', warn: 150, fail: 135, weight: 15, cue: '…' },
    // ...
  ],
}
```

- A check has `signal` (a name in `signals.ts`), an aggregation over the rep (`min|max|range|at:bottom|mean`), a comparison, `warn`/`fail` thresholds, a `weight`, and a `cue` (the English sentence inside `t()`).
- Result per check per rep: `pass | warn | fail` plus the measured value. **Rep score = 100 − Σ weight × penalty** with penalty 0 / 0.5 / 1 for pass / warn / fail, floored at 0; weights per pattern sum to 100.
- Per-exercise overrides = a partial pattern merged by `exercise-pattern` (`{ checks: { 'depth': { warn: … } } }`), so "box squat" or "sumo deadlift" are table entries, not code.
- **Universal checks** (every pattern with reps): concentric and eccentric tempo vs target, ROM consistency across reps (CV of ROM), left/right symmetry (when both sides are visible), form drop-off (score slope rep 1 → last). They run at the set level and add to the set score with their own weights; the pattern's weights are scaled to leave room (e.g. 80 pattern + 20 universal).
- Thresholds are **first guesses** (kept in one table, with units) to be tuned against real fixtures in phase 3; the doc for each pattern will say where each number came from. This is a coaching aid, not a measurement of injury risk; copy says so and the prompt keeps the existing "pain → see a professional" rule.

Per-pattern check lists exactly as in the brief (squat, hinge, horizontal pull, vertical pull, horizontal/vertical push, arms, lunge). Phase 3 implements `arm` (dumbbell curl) and `hpull` (row) first, on fixtures.

### Calibration

User height H (cm). In the frames where the whole body is visible and the person is upright (hip/knee/ankle angles near straight, all of nose, both heels visibility above 0.6), take the median pixel distance from nose to heel. MediaPipe has no crown point, so use a stored ratio (nose-to-heel ≈ 0.93 H, tuned on fixtures) → `cmPerPx`. When no such frame exists, calibrate from the median **segment-length model** (torso + thigh + shank, in fractions of H) over any visible frames, and mark `calib: 'estimated'`. Distances in checks are then cm; angles need no calibration. Uncalibrated results still score angle-based checks and skip the cm checks (marked "not measured"). Known limit: camera tilt and perspective; the camera hint and view detector warn about the worst cases.

## 5. Pose tracking

- `@mediapipe/tasks-vision` `PoseLandmarker`, `runningMode: 'VIDEO'`, one pose, in a **module Web Worker**. Frames are decoded in the page (an off-screen `<video>` seeked frame by frame, `createImageBitmap`, transferred to the worker). Seeking-based decode is deterministic and works with local files in both WebViews; real-time playback decode is not used.
- Presets: **Best** = `pose_landmarker_full`, every frame; **Faster** = `pose_landmarker_lite`, sampled to ~15 fps (reps and phases are interpolated back to the source timeline). Output per frame: 33 × `{x,y,z,visibility}` plus a world-landmark set for 3D angles.
- Assets are **bundled, not CDN**: `fetch-pose-assets.mjs` downloads the WASM files from the npm package and the `.task` models from Google's model bucket (`storage.googleapis.com`, reachable from CI), checks pinned sha256s, and places them under `dist/pose/`. The worker is given absolute same-origin URLs, so the library never reaches out. Spike must confirm in the browser network tab that no request leaves the origin.
- Size: WASM about 10 MB plus models about 6 MB (lite) and 9 MB (full). They are fetched on first use, cached by a dedicated cache in `sw.js`, and are **not** part of the precache. In the store apps they ship inside the app package (`webDir`), which counts towards store size; in the openGym Offline build they come bundled by design.
- Device caveats to verify in phase 2/7: WASM + worker in Android System WebView and iOS WKWebView (Capacitor serves from `https://localhost` / `capacitor://localhost`; module workers and WASM need recent WebView versions, the minimum OS versions in `docs/MOBILE.md` must be compared); `capture` on the iOS and Android file inputs (the existing form-video flow already depends on this); `NSCameraUsageDescription` / Android camera permission already present for the form-video flow (to confirm in `Info.plist` and the manifest); memory limits on long clips (cap the clip length, default 90 s, and the frame size to 640 px on the long edge).
- Telemetry: none. MediaPipe's library makes no network calls when given local asset URLs; the spike checks this explicitly.

## 6. The persisted record

`set.fc` on the set row (never the video, never landmarks). Target size under 6 KB, enforced in `record.ts`.

```ts
interface FormCheckRecord {
  v: 1
  at: number                      // ms
  pattern: PatternId | null
  model: 'full' | 'lite'
  view: 'side' | 'front' | '45' | 'unknown'; viewOk: boolean
  calib: 'height' | 'estimated' | 'none'
  fps: number
  score: number                   // 0-100 set score
  reps: Array<{
    score: number
    t: [start, bottom, end]       // seconds in the clip
    phases: { ecc: number; bottom: number; con: number; top: number }   // seconds
    m: Record<string, number>     // measured values by check id
    r: Record<string, 0 | 1 | 2>  // 0 pass, 1 warn, 2 fail
  }>
  universal: Record<string, { v: number; r: 0 | 1 | 2 }>
  signal?: number[]               // main signal of the best rep, 60 points, 0-255 quantised (for the chart)
  report?: CoachFormReport        // section 7, filled when the Coach answers
}
```

- A set holds at most one record; filming again replaces it. Cap: 24 per workout, as for set videos.
- `fc` is synced with the set (merge is field-level on the profile document; confirm in phase 6 that `sync-merge` treats it as an opaque set field like `media`) and appears in the JSON backup and any "export my data". The CSV export is unchanged.
- No new storage endpoints are needed: this is profile data. The only **new API route** is the Coach job (below).
- `NOT_COPIED` keeps a copied/duplicated set from carrying a record.

## 7. Coach report

New job kind `formcheck`: `POST /api/coach/formcheck` with `{ workoutId, entry, set, lang }` (server reads `set.fc` from the synced state, the same way a debrief reads the workout), same enqueue/poll/result machinery as `debrief`. On the phone with its own key, `coach-local.js` runs the same core.

**Payload** (allowlist, numbers only, new consent category `formchecks`): the set's logged `w`, `r`, `rir`/`rpe`, the exercise's pattern and name, the record (without the signal), the last N (default 5) records of the same exercise as compact trend rows, the exercise's progression policy and last `stalls` count. No images, no video, no landmarks, no notes.

**Computed locally, not asked of the model** (so the numbers cannot be hallucinated): per-rep scores, phase tables vs targets, fault ranking (weight × severity, with rep indexes and measured vs target), fatigue (rep 1 vs last, slope), trend vs previous (score delta, per-check delta). The model writes the words and makes the judgement calls.

**Report JSON** (`coach_contract: 1`, validated in `validate.js`, schema in `schemas.js`):

```ts
{ coach_contract: 1,
  summary: string,                  // 2-3 sentences, cites numbers
  faults: Array<{ check: string /* must exist in the record */, reps: number[], why: string }>, // ≤ 3, order checked
  fatigue: string,
  trend: string,                    // empty if no previous
  cue: string,                      // exactly one
  drill: string,                    // exactly one
  load: 'keep' | 'add' | 'drop', loadWhy: string }
```

- The validator refuses a fault whose `check` is not in the record or whose reps are out of range, more than one cue/drill, a `load` outside the enum, and anything medical-sounding handled by the existing rules.
- **Load call vs progression rules:** `prompts/common.md` rule 4 says the progression engine alone sets loads. So `load` is a *recommendation about form-adjusted progression*, and the validator downgrades it: `add` is only allowed when set score ≥ 80, no `fail` checks and (RIR ≥ 1 or unknown); `drop` only when score < 60 or a `fail` on a safety-tagged check; otherwise forced to `keep`. The app shows it as a note and never edits the plan or the next session's weight. (Decision 4.)
- System prompt (`prompts/formcheck.md`): an experienced, direct personal trainer; reads numbers only; one main cue; "judge the set, never the person"; same pain rule.
- **Fallback:** on provider failure, an invalid answer after the repair round, a disabled Coach or a guest, `local-report.ts` renders scores, the ranked checks, fatigue and trend, and the top cue is the highest-ranked fault's cue text, translated. The record is saved either way.

## 8. UX flow

1. Exercise block ⋯ menu and a camera button on the set row (when module on and exercise has a pattern or universal-only support): **Check form**.
2. Sheet step 1: where to put the phone (pattern's `view.hintKey` with a small diagram), "Best / Faster", height prompt if `S.heightCm` is missing.
3. Step 2: film (native capture input) or pick a video. Step 3: progress bar with fps, cancel. Step 4: warn if detected view differs from the best view; offer to continue.
4. Results: replay with skeleton, rep score chips, signal chart with rep markers, checks list (pass/warn/fail with measured vs target), cue bar. "Save to this set" writes `set.fc`; the Coach report loads under it if the Coach is on (consent sheet as for any job).
5. History: the workout detail shows a score chip on sets with `fc` and opens the stored numbers and report. **There is no replay in history**, because the video is not kept; if the user also kept it through the Form videos module, the existing video shows.

## 9. Module, i18n, docs

- Module `formcheck`, group `training`, icon `camera`, `defaultOff`. Gates every surface with `isOn(S, 'formcheck')`. Switching it off hides the buttons and the score chips and keeps the data. Unlike Coach/MCP elsewhere, the MCP tools read the data regardless of the module state (consistent with `docs/MODULES.md`).
- i18n: every string in `t()`, added to **all 28 packs**; pt-BR fingerprint test applies. Cue sentences are the "cue keys". Expect roughly 150-250 strings (check names, cues, hints, phases, report headings). Unreviewed machine translations would be flagged in the PR for native-speaker review.
- `docs/MODULES.md` table and developer notes, `docs/AI_COACH.md` (new job and category), `docs/MOBILE.md`, `docs/README.md`.

## 10. MCP tools (read-only)

- `list_form_checks { exercise?, from?, to?, limit? }`: date, exercise, pattern, set score, rep count, weight × reps, RIR.
- `get_form_check { workout, set }`: the record plus the report text and the ranked faults.
- `compare_form_checks { exercise, from?, to? }` or `{ a, b }`: score trend, per-check changes, fatigue and tempo drift between dates, using `lib/form/trend.ts` so the app and MCP agree.
Registered in `server.js` `ALL_TOOLS` (not in `WRITES`), documented in `mcp/README.md`, scoped-token behaviour in the remote server checked in phase 6 (`src/http.js` / `remote.js`).

## 11. Tests

- Pure libs: unit tests beside each file. Engine tests run on JSON **landmark fixtures** (`lib/form/fixtures/`): a few clean and a few faulty reps per pattern, with a README stating origin and licence. Fixtures are recorded by the spike from real clips (needs a clip: see Decision 6).
- Exercise mapping: coverage snapshot over the full catalogue.
- Validator: accepts a good report, refuses each class above; the repair loop is covered with the existing fixture CLI (`api/coach/fixture-cli.mjs`).
- API: route + `openapi-routes.test.js` parity. MCP: tool tests. Frontend: component tests for the sheet with a **stubbed pose client** (no WASM in vitest). Checks CI runs besides suites: `check-locales`, `check-source-strings --strict`, `build-coach-assets --check`, `build-api-docs --check`.
- Real browser: Playwright spike/e2e of the WASM worker (Chromium is available in this environment; CPU only), and manual notes for iOS/Android WebViews.

## 12. Risks

- Single-camera 2D pose is noisy: depth, bar path and L/R symmetry are only as good as camera placement. We surface `viewOk` and `calib` on every result and prefer "not measured" to a wrong number.
- Performance on old phones (Best on 60 s of 60 fps video is slow); the Faster mode, clip cap and progress/cancel exist for this.
- Bundle/store size and CSP are real deploy changes (`wasm-unsafe-eval`), affecting every self-hosted CSP override.
- AGPL: MediaPipe (Apache-2.0) and the pose models (Apache-2.0) are compatible; their notices go in `NOTICE.md`.
- Not medical advice; copy and prompt say so.

## 13. Decisions needed before phase 2

1. **Module default.** Off for existing installs is the brief. For *new* profiles: also off (recommended: heavy download, camera use), with the Modules page preset "Everything" turning it on?
2. **`Everything` preset** includes `formcheck` (recommended), "Just training" and "Training and body" do not.
3. **New dependency** `@mediapipe/tasks-vision` in `frontend/`, and an asset download step instead of committing about 16 MB of binaries (recommended: download + pinned sha256, cached in CI). Alternative: commit the files with Git LFS.
4. **Load call**: advisory only and clamped by the rules in section 7 (recommended), versus letting the Coach's call stand.
5. **CSP**: OK to add `'wasm-unsafe-eval'` to `script-src` by default, with the same change in Helm/Kubernetes/Nix examples?
6. **Test clip for fixtures.** The sandbox has no sample video and cannot film. Please supply a short clip you filmed (a dumbbell curl and a row, side view, 5-8 reps), or allow me to use a permissively licensed clip from an allowed host. Without one, phase 2 can only prove the worker pipeline on a synthetic or public video, and phase 3 fixtures would be synthetic until real ones replace them.
7. **Where the work lands.** I cloned the upstream `DuarteSantos8/opengym` read-only to `/home/user/duartesantos8/opengym`; the session has no push access to it or to your fork. To get commits onto your fork I need it attached (`add_repo` with push access) or you pull the branch from here.

## 14. Phase 2 spike results

Run on the dev page `frontend/pose-spike.html` (dev server only, not in the production build) in this
environment's headless Chromium, CPU only, against a 2.2 s 522x294 side-view curl clip.

| Preset | Model | Frames | Model, median per frame | End to end |
|---|---|---|---|---|
| Faster | lite, 15 fps grid | 34, person found in 34 | 30 ms | about 21 frames/s |
| Best | full, 30 fps grid | 67, person found in 67 | 52 ms | about 15 frames/s |

This is a desktop-class CPU with no GPU delegate; phones will differ and are still to be measured (phase 7).
The landmarks look right: the right elbow angle runs 170, 14, 170 degrees across the clip, one rep.

Findings that change the plan above:

1. **MediaPipe phones home.** The library's JavaScript POSTs usage logs to `https://odml.pa.googleapis.com/v1/log`
   (on a 60 s timer and when a tracker is closed). The first spike run made that request. That breaks the
   no-telemetry rule, so the worker installs `lib/pose/offline-guard.ts` first, which refuses every fetch, XHR,
   beacon and WebSocket that is not same-origin. With it, the run makes **no request off this origin**
   (checked in the browser; the unit test covers the guard). Any CSP `connect-src` cannot do this job, because
   the app's own policy allows `https:` for the Coach. Keep the guard, and keep checking the network list in
   the spike whenever the library is upgraded.
2. **Module worker needs the module WebAssembly loader.** The default loader uses `importScripts`, which a
   module worker lacks ("ModuleFactory not set"). `forVisionTasks(base, true)` fixes it, and only
   `vision_wasm_module_internal.{js,wasm}` is needed, so the other pair is not shipped.
   Assets are 29 MB in total (wasm 14.7 MB, models 5.8 MB lite and 9.4 MB full), larger than the 16 MB guessed in section 5.
   Everything under `public/pose/` is copied into every build, so before the feature ships, the Docker and
   mobile builds need a decision on where these files live (Decision 3 stays open).
3. **There is no SIMD-free fallback in 1.4.0**: only the one WebAssembly variant ships. Older WebViews without
   WASM SIMD (Safari before 16.4, and the app's iOS target is 15.5) cannot run Form Check; the module must hide itself there.
4. H.264 MP4 decodes in Chromium here. The browser does not expose a video's frame rate, so "Best" is a 30 fps
   seek grid (section 5 says "every frame"; this is the practical equivalent).
5. Fixture: `frontend/src/lib/form/fixtures/dumbbell-curl-side.landmarks.json` (one rep, from a GPL-3.0 sample clip
   whose video is not committed). A row clip and clips you filmed are still needed.

## 15. As built

### What exists

| Part | Where |
|---|---|
| Tracker (worker, client, offline guard, asset fetch, support probe) | `frontend/src/lib/pose/`, `frontend/scripts/fetch-pose-assets.mjs` |
| Analysis: smoothing, calibration, rep finding, phases, checks as data, scoring, trend, record | `frontend/src/lib/form/` (tests beside every file, landmark fixtures in `fixtures/`) |
| Screens | `frontend/src/components/FormCheck/` (sheet, badge, detail sections, Coach report card) |
| Stats, Form part | `components/FormCheck/FormStatsCard.jsx` over `lib/form/stats.ts`: score over time per exercise, the most common faults (one exercise or all) and fatigue across the filmed sets of an exercise in a workout. Shown with the module on and at least one saved check; a part of its own (`form`) in `lib/page-layout.js`, movable in Customize like the others |
| Your limits | `lib/form/limits.ts` and `components/FormCheck/LimitsSheet.jsx`: per pattern, a check can be switched off (one always stays on) or its warn and fail moved, within bounds per unit and kept in order. Stored as `S.formLimits` (only what differs, a plain synced setting), merged over the pattern before `analyse`. The record keeps the tune it was scored with (`fc.tuned`), and the results, the local report, the Coach brief and the MCP tools read the record against it, so an old check still explains itself after the limits change |
| Live coach | `components/FormCheck/LiveCheck.jsx` over `lib/pose/live.ts` (camera frames to the pose worker, dropping frames while it is busy), `lib/form/live-coach.ts` (re-runs `analyse` on the frames so far, every half second or less often in long sets, and tells each finished rep once with its score and costliest fault) and `lib/form/framing.ts` (whole body in view, distance, side or front, held over a second). Front camera by default, mirrored, a countdown, voice through `lib/speech.js`, a 90 s limit. "Finish set" runs `analyse` once more; the record carries `live: true` and is saved like a filmed one. No video is recorded |
| Live coach: the data | The last second of the countdown joins the set (`Preroll`), so a rep begun on "1" is counted with its real timing. Before the last analysis the set is cut (`LiveCoach.cutAt`) half a second after the body was last wholly in the picture (`framing.ts inView`: the walk back to the phone) or 1.5 s after the last rep or movement, whichever is sooner, never before a rep that was announced; the cut is used only when it still finds every announced rep. A rep counts as over when its movement is (`repDone`), not when the rest after it ends, so a still stand after the set is no longer the last rep's "rest". `TrackingWatch` notices when nobody has been tracked for 1.5 s or the tracker delivers under 8 frames a second |
| Live coach: guided | `lib/form/guide.ts`: a script for every pattern (`GUIDES`, one per `PatternId`, `generic` included). In the picture, it says how to get into position (`setup`), then holds the starting position to the pattern's `start` checks (angles from one frame, `frameCtx`: a plank for a push-up, arms straight, the weight at the shoulders...) and shows and says what is wrong (`IssueVoice`: once it has held, again when it changes or after 8 s) before the countdown can start. "Go" comes with the first move (`go`). During the set `RepGuide` follows the main signal frame by frame (smoothed over 0.1 s, the rest level learnt from the starting position): `out` as a rep leaves the start (half the pattern's `minTravel`), `turn` once it has turned at the work end, both also shown big on the camera, and a `watch` warning (at most one a rep, held 0.25 s, some measured from where the rep began) when the form breaks. After each rep: its number, and the fix the first time a fault comes (then only the number while it repeats). At the end: `exit` (how to finish the set) and `scoreWords`: the score and the fault that cost the most reps (`setFault`), or a clean set. One voice (`VoiceLane`, timed on the tracker's clock): a movement cue that would land on top of something still being said is left out, never said late. The voice setting picks Guide me (the default), Every rep (number, score and fix), Count and fixes, or Count only; setup, Go, the exit and the score are said in all of them. Framing now measures the body along the frame's width too, so a plank or a bench is not "too far" |
| Live coach: hands-free and access | The set can end on its own (`LiveCoach.endDue`): after the first rep, 6 s with no new rep and no movement (`movementOf`: a joint travelling 6 % of the torso's length in half a second); the screen counts the last 3 s down and the voice says "Set done.". The voice can say everything, the count and the fixes, or the count only. With the voice off, each rep goes to a screen reader in full (a polite live region); with it on, only the voice speaks, so the two do not talk over each other. The reps so far are a list a screen reader can walk, every score has a word beside its colour ("Good form", "Some to fix", "Needs work"), the numbers are sized to be read from a few metres, the focus moves to Start and then to Finish set, and losing the body mid-set is shown, announced as an alert and said once. These choices stay on the device (`lib/form/live-prefs.ts`, `og_live_coach`), like the picked voice |
| Live coach: per style | `lib/form/style.ts`: the coach style (the AI Coach's `style`, or one picked in the live coach's options, or Form only) adds one cue on top of the form checks, never in place of one, and never changes a score. Bodybuilding and mobility ask for a slower way down, calisthenics for control, every style but Olympic weightlifting and cardio for the full range (as a share of the set's best rep), mobility for a pause at the end, cardio and HIIT for a steady pace (against the set's median rep). A rep's form fault always comes first; the set's closing words name a style cue only when it came up in at least half the reps and no form fault did. The pick is stored with the other live-coach choices (`live-prefs.ts`, `style`: `null` follows the AI Coach, `'none'` is Form only) |
| Tracking speed | `lib/pose/device-speed.ts`: per device, the measured ms per frame of each model and whether the GPU delegate worked (`og_pose_speed` in local storage). The worker tries the GPU delegate first and falls back to the CPU. Auto quality picks Faster where the full model took over 110 ms a frame; the live coach starts on the light model until a run shows the full one keeps up |
| Steadier input | `lib/pose/frame-signature.ts`: a 24 by 24 grey signature per frame; frames that barely changed reuse the last landmarks (at most 2 in a row), and a clip whose first frames are blank throws `undecodable` (an HEVC clip the WebView cannot decode). `lib/form/smooth.ts` drops single-frame spikes and fills gaps up to the limit along a curve (cubic Hermite, clamped) |
| 3D angles | The world landmarks (metres, hip-centred) are kept per frame. Joint angles (elbow, knee, hip, shoulder, body line) use them when the clip is filmed from the front or at 45 degrees, where the 2D angle is foreshortened; the side view keeps 2D. The record says so with `in3d: true` |
| Module | `lib/modules.js` (`formcheck`, `defaultOff`) |
| Coach job `formcheck` | `api/coach/core/formcheck.js`, `prompts/formcheck.md`, `POST /api/coach/formcheck` (in `api/openapi.yaml`), on the phone `lib/coach-local.js` |
| MCP tools | `mcp/src/formcheck-tools.js`: `list_form_checks`, `get_form_check`, `compare_form_checks` |
| Data | `set.fc` on the logged set: numbers only, about 340 bytes per rep, carried by the normal sync and the JSON export |

Decisions taken (the recommended answers to section 13): off by default and included in the Everything preset; the
`@mediapipe/tasks-vision` dependency with a pinned-sha256 asset download; the load call is advice only and clamped;
`'wasm-unsafe-eval'` in the web image's CSP. Nothing was added to `api/`'s dependencies.

### Verified

- Unit and component tests: the pose and form libs, the sheet (including React StrictMode), the report card, the Coach
  validator and clamp, the MCP tools, the backup round trip. Full suites: frontend 12050 pass, api 1184 pass, mcp 227 pass.
  The only frontend failures are 2 date-dependent StreakCalendar tests that fail on the untouched upstream too.
- `tsc`, `check-locales`, `check-source-strings --strict`, `build-coach-assets --check`, `build-api-docs --check`, and the
  production build (the worker is emitted as its own 156 KB chunk).
- Real browser (headless Chromium, dev server): Settings module on, open a workout, Check form, enter a height, pick a clip.
  The sheet tracked the 2.2 s curl clip in about 12 s end to end (including first load of the 29 MB of assets), showed a
  score with faults, and Save to this set wrote `set.fc` (numbers and the calibration source only, no video, no
  landmarks). The browser's request list had no request outside the app's own origin.
  This run found a real bug that unit tests had missed: under StrictMode a guard flag stayed set after the
  simulated unmount and silently dropped the clip. Fixed, with a regression test.

- Live coach (headless Chromium with a fake camera): the camera opened, the worker came up on the GPU delegate with the
  light model, the framing help said "Step into the picture." (no person in the test pattern), the countdown ran, and
  Finish set reported that no one was tracked. Component tests replay a synthetic curl through the real coach, engine
  and store: reps are told and spoken, the saved record carries `live: true` and no landmarks.

### Still open

- **Live coach on phones.** Frame rate and heat on real phones are untested; the light model is the starting point.

- **Real clips.** The only fixture from a real clip is a single-rep side-view curl from a GPL-3.0 sample video (the video is
  not committed). Send a curl and a row you filmed (side view, 5 to 8 reps) to replace it and to tune the thresholds.
  The other patterns are exercised on synthetic landmarks (`lib/form/test-synth.js`).
- **Phones.** Speed on real iOS and Android hardware, and WebAssembly SIMD on older WebViews, are untested. The module hides
  itself where `poseSupport()` says no.
- **Offline on the web.** The service worker caches successful same-origin answers, so the pose files work offline after
  the first use, but they are not pre-cached at install. The phone apps bundle them.
- **Build size.** The pose files add about 29 MB to a web image and to each mobile bundle.
- **Translations.** The Form check strings exist in every locale pack as English; only the Coach switch-off line is translated.
- **State growth.** About 0.4 KB per rep per checked set; a workout holds a bounded number of checks.
- CSP: only `web/Dockerfile` sets a policy, and it carries the change. A reverse proxy that adds its own
  `script-src` must allow `'wasm-unsafe-eval'` too.
