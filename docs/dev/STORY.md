# Story mode

An optional module (Settings → Modules, off until switched on) that tells your training as an
original shonen story. A rookie walks into a hidden dojo, trains under a gruff sensei and climbs
the ranks from E to S, one chapter a level. The only rival is yourself.

No existing anime characters, names or art are used. The visuals are drawn in CSS and SVG (speed
lines, impact bursts, manga panels), so the module adds no dependencies and no image files.

## Read back, not stored

Everything comes from the training log (`frontend/src/lib/story/`), the way levels and streaks
already work. Two devices, a restored backup or an import all tell the same story, and a deleted
workout takes its part of the story with it. The only things stored are the day the story started
and, with a Coach, the chapters it told (see "The AI coach" below):

```js
S.story = { since: '2026-12-16', scenes: { 7: { title, lines, sig, at } } }  // a plain profile setting, merged whole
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
| `timeline.ts` | The XP of each day, so the day each level was reached is where its chapter begins. Chapter n holds the training after level n was reached, up to the session that reached n + 1. |
| `copy.ts` | The words: the six arcs, chapter lines picked by the chapter's number (never at random), the prologue, quests and bosses. Every line is in every locale pack. |
| `finish.ts` | What one finished workout did: the story without it and with it, side by side. XP earned, levels and arcs reached, quests cleared, records, boss fights won. |
| `index.ts` | `storyOf(S, today)`: all of the above in one object for the screens. |

The app saves a session with its start and time zone, not a day, and stores a session logged later
at the end of the list. `facts.ts` `e1rmByDay` hands lib/onerm.ts the workouts in day order, each
with its day, so records and bosses read app-logged and imported sessions alike.

## In a workout

- **The finish scene** (`components/StoryFinish.jsx`, in the workout summary under its buttons, so
  Done stays one tap away): the XP stamped big, the bar filling from where the session found you,
  then a level or rank reached, quests cleared and bosses beaten. When nothing big happened the
  sensei says one of three lines, picked by the workout so it reads the same every time.
- **The record moment** (`components/story-burst.ts`, from Workout's record cheer): speed lines and
  "Record!" stamped over the screen for a moment, next to the existing sound, buzz and voice cue.
  It takes no tap and moves no focus; with reduced motion it only shows.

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

## The story

Six arcs, one per rank:

| Rank | Arc | Opens with |
| --- | --- | --- |
| E | The Dojo Gate | A rookie at the gate of a hidden dojo; the sensei does not look up. |
| D | Iron Habits | The rookie is gone; someone who shows up stands there instead. |
| C | The Shadow Rival | A shadow that lifts what you lifted last month follows you in. |
| B | The Mountain Trial | Up the mountain: thinner air, the same bar. |
| A | The Hundred Battles | The other students go quiet when you walk in. |
| S | Beyond the Limit | No rank above this one, only the next session. |

A chapter tells how many times you came back, the record with the biggest step over your best
before it (or that there was none), and closes with a line from the sensei. The chapter you are
in says it is still being written.

## The AI coach

Without a coach, chapters are written from templates filled with your real numbers. With one set
up, the coach can rewrite a chapter as a personal scene. The mechanics above never depend on it.

- **What goes out** (`lib/story/brief.ts`): one chapter's facts (number, rank, dates, sessions, work
  sets, its records by biggest step, the boss fights when it is the current chapter), exercise
  names instead of ids, its plain text and the chapter before it for tone. Nothing else.
- **The job** (`api/coach/core/story.js`, prompt `api/coach/prompts/story.md`): the server, or the
  phone with its own key, bounds the brief again and asks for a title and 2 to 6 short paragraphs.
  The validator refuses plan changes and any weight that is not one of the chapter's estimates;
  em dashes are made plain.
- **Keeping it** (`lib/story/scenes.ts`, `lib/story/coach-scene.ts`): the scene is stored in
  `S.story.scenes` with the chapter's fingerprint, the 40 newest kept. It shows only while the
  chapter still reads the same, so the chapter being written asks again after the next session.
  A scene that arrived while the app was closed is collected when the Story screen opens.

## Plan

1. Rules and the module switch (this note, `lib/story/`).
2. Chapter and prologue templates, in every locale pack.
3. The Story screen and the Home card.
4. The finish-workout scene and the PR moment.
5. A story job for the coach, in `api/coach/core/` so the phones run it too.

All five steps are in.
