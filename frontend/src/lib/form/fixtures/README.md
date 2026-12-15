# Landmark fixtures

Recorded pose-tracker output (lib/pose, MediaPipe PoseLandmarker), so the form analysis is tested
without video. Format (`v: 1`): `{ source, model, preset, width, height, durationSec, frames: [{ t, found, lm, wl }] }`.
`lm` is 33 × (x, y, z, visibility), x and y 0 to 1 across the frame; `wl` is 33 × (x, y, z) metres.
Made with the dev page `/pose-spike.html` ("Save landmarks JSON"), rounded to 4 decimals.

| File | Clip | Model | Notes |
|---|---|---|---|
| `dumbbell-curl-side.landmarks.json` | `sample_bicep_curl.mp4`, 2.2 s, 522x294, side view, right arm | full, 30 fps grid | One curl rep. Left arm hidden (visibility about 0.05). |

Source of the clip: `sample_bicep_curl.mp4` from github.com/stevenzchen/pose-trainer (GPL-3.0). Only the
numbers derived from it are kept here; the video is not in this repository. Replace with clips you
filmed yourself as soon as there are some, and record who filmed them and under what licence.
