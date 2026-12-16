// Story mode: the chapters the Coach has told (the `story` job), kept on the profile beside the
// day the story started: S.story = { since, scenes: { [chapter]: { title, lines, sig, at } } }.
// It syncs as one setting, the newest copy winning, like the rest of S.story.
//
// A scene is shown only while its chapter still has the fingerprint it was told from
// (lib/story/brief.ts sig); otherwise the plain version is, and the Coach can be asked again.
// The state is the client's and comes back from other devices, so a scene is read with bounds.
import type { State } from '../../types/model.ts'

export interface StoredScene { title: string; lines: string[]; sig: string; at: number }

/** Scenes kept: the newest, by when they were told. */
export const MAX_SCENES = 40
const MAX_LINES = 6
const MAX_LINE = 400
const MAX_TITLE = 80

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

function readScene(v: unknown): StoredScene | null {
  if (!isObj(v) || typeof v.title !== 'string' || !v.title.trim() || !Array.isArray(v.lines)) return null
  const lines = v.lines.filter((l): l is string => typeof l === 'string' && !!l.trim()).slice(0, MAX_LINES).map(l => l.slice(0, MAX_LINE))
  if (!lines.length) return null
  return { title: v.title.slice(0, MAX_TITLE), lines, sig: typeof v.sig === 'string' ? v.sig : '', at: Number(v.at) || 0 }
}

/**
 * The scene told for chapter `n`, or null. With a `sig`, only a scene told from that fingerprint;
 * with null, whatever was told last (the chapter before, as context for the next one).
 */
export function sceneOf(S: Partial<State> | null | undefined, n: number, sig: string | null): StoredScene | null {
  const scenes = (S as { story?: { scenes?: unknown } } | null | undefined)?.story?.scenes
  if (!isObj(scenes)) return null
  const s = readScene(scenes[String(n)])
  return s && (sig === null || s.sig === sig) ? s : null
}

/** Keeps `scene` as chapter `n`'s, told from `sig`. Mutates `s` (inside a store update). */
export function putScene(s: State, n: number, scene: { title: string; lines: string[] }, sig: string, at: number = Date.now()): boolean {
  const told = readScene({ ...scene, sig, at })
  if (!told || !(n >= 1)) return false
  const story = (s as { story?: Record<string, unknown> }).story
  const old = isObj(story?.scenes) ? story.scenes : {}
  const kept = Object.entries({ ...old, [String(n)]: told })
    .map(([k, v]) => [k, readScene(v)] as const)
    .filter((e): e is readonly [string, StoredScene] => !!e[1] && /^\d+$/.test(e[0]))
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, MAX_SCENES)
  ;(s as { story?: Record<string, unknown> }).story = { ...(isObj(story) ? story : {}), scenes: Object.fromEntries(kept) }
  return true
}
