// Story mode: asking the Coach to tell one chapter (the `story` job), and keeping the scene on the
// chapter. Runs outside the screen, the way a form check report does (lib/form/coach-report.js):
// leaving the Story screen while the Coach writes does not lose the scene. The answer is matched to
// the chapter by its number and fingerprint, so a scene for a chapter that has changed meanwhile
// is not shown as if it were current.
import type { StoryBrief } from './brief.ts'

export const POLL_MS = 2500
export const MAX_WAIT_MS = 150000

export interface StoryPending {
  id: string
  kind: string
  ref?: { n?: number; sig?: string } | null
  scene?: { title: string; lines: string[] } | null
}
interface StatusReply {
  job?: { id?: string } | null
  pending?: StoryPending | null
  last?: { id?: string; outcome?: string; errorClass?: string | null } | null
  lastError?: { detail?: string | null } | null
}
export interface SceneDeps {
  request(brief: StoryBrief, sig: string): Promise<{ job?: { id?: string } } | null | undefined>
  status(): Promise<StatusReply | null | undefined>
  resolve(body: { id: string; accepted: string[] }): Promise<unknown>
  /** Keeps the scene on chapter `n`, told from `sig`; false if it could not be kept. */
  apply(n: number, sig: string, scene: { title: string; lines: string[] }): boolean
  sleep?(ms: number): Promise<void>
  pollMs?: number
  maxWait?: number
}
export type SceneResult = { ok: true } | { ok: false; errorClass: string; detail?: string | null }

const running = new Map<number, Promise<SceneResult>>()
/** The scene already being asked for on chapter `n`, if any, so a reopened screen can wait on it. */
export const sceneInFlight = (n: number): Promise<SceneResult> | null => running.get(n) || null

const nap = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

/** A story answer the status holds, for the chapter and fingerprint asked, or null. */
export const storyAnswer = (p: StoryPending | null | undefined, n: number, sig: string | null, id?: string | null): StoryPending | null =>
  p && p.kind === 'story' && p.ref?.n === n && (sig === null || p.ref?.sig === sig) && (!id || p.id === id) && p.scene ? p : null

export function askForScene({ brief, sig }: { brief: StoryBrief; sig: string }, deps: SceneDeps): Promise<SceneResult> {
  const n = brief.chapter.n
  const existing = running.get(n)
  if (existing) return existing
  const wait = deps.sleep || nap
  const run = (async (): Promise<SceneResult> => {
    const started = await deps.request(brief, sig)
    const id = started?.job?.id
    const t0 = Date.now()
    while (Date.now() - t0 < (deps.maxWait ?? MAX_WAIT_MS)) {
      await wait(deps.pollMs ?? POLL_MS)
      let s: StatusReply | null | undefined = null
      try { s = await deps.status() } catch { continue }
      const p = storyAnswer(s?.pending, n, sig, id)
      if (p) {
        const landed = deps.apply(n, sig, p.scene!)
        try { await deps.resolve({ id: p.id, accepted: ['story'] }) } catch { /* it expires by itself */ }
        return landed ? { ok: true } : { ok: false, errorClass: 'gone' }
      }
      if (!s?.job && s?.last && (!id || s.last.id === id) && s.last.outcome && s.last.outcome !== 'ready') {
        return { ok: false, errorClass: s.last.errorClass || 'internal', detail: s.lastError?.detail || null }
      }
    }
    return { ok: false, errorClass: 'timeout' }
  })().finally(() => { running.delete(n) })
  running.set(n, run)
  return run
}

/**
 * A scene that arrived while nobody waited for it (the app was closed mid-wait): kept on its
 * chapter, with the fingerprint it was told from, and the slot handed back. Returns the chapter, or
 * null when the status holds no story answer.
 */
export async function collectScene(deps: Pick<SceneDeps, 'status' | 'resolve' | 'apply'>): Promise<number | null> {
  let s: StatusReply | null | undefined = null
  try { s = await deps.status() } catch { return null }
  const p = s?.pending
  if (!p || p.kind !== 'story' || !p.scene || !(Number(p.ref?.n) >= 1)) return null
  const n = Number(p.ref!.n)
  if (running.has(n)) return null
  deps.apply(n, String(p.ref?.sig || ''), p.scene)
  try { await deps.resolve({ id: p.id, accepted: ['story'] }) } catch { /* it expires by itself */ }
  return n
}
