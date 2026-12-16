# Story mode

An optional module (Settings → Modules, off until switched on) that tells your training as an
original shonen story. A rookie walks into a hidden dojo, trains under a gruff sensei and climbs
the ranks from E to S, one chapter a level. The only rival is yourself.

No existing anime characters, names or art are used. The visuals are drawn in CSS and SVG (speed
lines, impact bursts, manga panels), so the module adds no dependencies and no image files.

## Read back, not stored

Everything comes from the training log (`frontend/src/lib/story/`), the way levels and streaks
already work. Two devices, a restored backup or an import all tell the same story, and a deleted
workout takes its part of the story with it. The only thing stored is the day the story started:

```js
S.story = { since: '2026-12-16' }  // a plain profile setting, merged whole
```

Switching the module off and on keeps that day, so the prologue never changes.

Nothing depends on the profile's unit or body weight: a lifter in kg and one in lb level up at the
same pace.

## The parts

| File | What it reads |
| --- | --- |
| `facts.ts` | One summary per training day: sessions, work sets, exercises, minutes, records. A record is a session whose estimated 1RM beats every earlier one (the first session is a baseline). |
| `level.ts` | XP, level, rank and chapter. Level n starts at 150 · n(n−1)/2 XP. Ranks E (1), D (5), C (10), B (15), A (20), S (30) are the arcs; each level is a chapter. |
| `stats.ts` | Strength (records), endurance (work sets), discipline (weeks trained, recent ones twice), 1 to 99. |
| `quests.ts` | One daily quest and two weekly ones, picked by date so every device agrees, sized from your own recent training. |
| `boss.ts` | The boss of a lift is your best estimated 1RM from before the last 28 days. Beat it inside the window to win. Lifts are your key lifts, or the three trained most lately. |
| `prologue.ts` | The training logged before the story started, told once as the story so far. Its XP counts in full. |
| `index.ts` | `storyOf(S, today)`: all of the above in one object for the screens. |

### XP

| Source | XP |
| --- | --- |
| A session | 20 |
| A work set (up to 40 a session) | 2 |
| A record | 15 |
| A week with training | 10 |
| A daily quest done | 25 |
| A weekly quest done | 50 |

Three steady sessions a week lands around level 15 (rank B) after a year and S rank after about
four.

## The AI coach

Without a coach, chapters are written from templates filled with your real numbers. With one set
up, the coach can rewrite a chapter as a personal scene. The mechanics above never depend on it.

## Plan

1. Rules and the module switch (this note, `lib/story/`).
2. Chapter and prologue templates, in every locale pack.
3. The Story screen and the Home card.
4. The finish-workout scene and the PR moment.
5. A story job for the coach, in `api/coach/core/` so the phones run it too.
