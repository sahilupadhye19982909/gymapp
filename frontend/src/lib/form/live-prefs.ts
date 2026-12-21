// The live coach's own choices, kept on this device: whether it talks, how much it says after a
// rep, and whether the set ends on its own when you stop. They belong to where the phone is
// propped and who is listening, not to the profile, so they are not synced (as the voice picked
// in Settings is not, lib/speech.js). A choice that cannot be read is the default again.
import { VOICE_DETAILS, type VoiceDetail } from './live-coach.ts'

export interface LivePrefs {
  /** Spoken cues on (where this device can speak). */
  voice: boolean
  detail: VoiceDetail
  /** End the set on its own a few seconds after the last rep. */
  handsFree: boolean
}

export const LIVE_PREFS_KEY = 'og_live_coach'
export const LIVE_PREFS_DEFAULT: LivePrefs = { voice: true, detail: 'guide', handsFree: true }

type Store = Pick<Storage, 'getItem' | 'setItem'>
const store = (): Store | null => { try { return globalThis.localStorage ?? null } catch { return null } }

/** Whatever was stored, made safe: unknown keys dropped, wrong types back to the default. */
export function cleanLivePrefs(raw: unknown): LivePrefs {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  return {
    voice: typeof o.voice === 'boolean' ? o.voice : LIVE_PREFS_DEFAULT.voice,
    detail: VOICE_DETAILS.includes(o.detail as VoiceDetail) ? o.detail as VoiceDetail : LIVE_PREFS_DEFAULT.detail,
    handsFree: typeof o.handsFree === 'boolean' ? o.handsFree : LIVE_PREFS_DEFAULT.handsFree
  }
}

export function readLivePrefs(s: Store | null = store()): LivePrefs {
  try { return cleanLivePrefs(JSON.parse(s?.getItem(LIVE_PREFS_KEY) || 'null')) } catch { return { ...LIVE_PREFS_DEFAULT } }
}

export function writeLivePrefs(p: LivePrefs, s: Store | null = store()): void {
  try { s?.setItem(LIVE_PREFS_KEY, JSON.stringify(cleanLivePrefs(p))) } catch { /* private mode: kept for this visit only */ }
}
