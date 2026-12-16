// The Form Check flow for one set: tell it the exercise's camera angle and quality, film or pick a
// clip, watch it get tracked on this device, read the results and keep the numbers with the set.
// The video and the landmarks are held in memory for the replay and dropped when the sheet closes
// (docs/FORM_CHECK.md): only the record goes in the state.
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store/useStore.js'
import { useUI } from '../../store/useUI.js'
import { t } from '../../lib/i18n.js'
import { Button, Segmented, TextField } from '../ui.jsx'
import Icon from '../Icon.jsx'
import FormCheckResults from './FormCheckResults.jsx'
import CoachReportCard from './CoachReportCard.jsx'
import { analyseVideo } from '../../lib/pose/client.ts'
import { poseSupport } from '../../lib/pose/support.ts'
import { PRESETS, MAX_CLIP_SEC } from '../../lib/pose/assets.ts'
import { runFormCheck, loadVideo } from '../../lib/form/run.js'
import { limitsOf } from '../../lib/form/limits.ts'
import { limitsSheet, hasLimits } from './LimitsSheet.jsx'
import { attachFormCheck, attachSavedFormCheck, earlierChecks } from '../../lib/form/flow.js'
import { patternOf } from '../../lib/form/patterns/index.ts'
import { trendOf } from '../../lib/form/trend.ts'
import { heightOf, heightText, heightUnitFor, parseHeight } from '../../lib/form/height.js'
import { autoClipPreset, readSpeed } from '../../lib/pose/device-speed.ts'
import LiveCheck, { liveSupported } from './LiveCheck.jsx'
import './form-check.css'

const toast = m => useUI.getState().toast(m)

/** Opens the flow for set `at` ({ entry, set }) of the session in progress, or of the saved
 *  workout `w`. `exId` and `pattern` come from the exercise; `title` names it. */
export function formCheckSheet({ at, w = null, exId, pattern, title }) {
  useUI.getState().openSheet(close => <FormCheckSheet at={at} w={w} exId={exId} pattern={pattern} title={title} close={close} />)
}

const ERRORS = () => ({
  'no-person': t('No one was found in the clip. Film again with your whole body in the frame and good light.'),
  'too-short': t('That clip is too short to check. Film the whole set.'),
  'no-reps': t('No full reps were found. Film the whole set from the first rep to the last.'),
  unreadable: t('This phone could not read that video. Try filming it again.'),
  undecodable: t('This phone cannot decode that video (often a High Efficiency clip). Set the camera to Most Compatible, or use Live coach.'),
  failed: t('Form check could not run on this device.')
})
// The same reasons, said for the live coach, where there is no clip.
const LIVE_ERRORS = () => ({
  'no-person': t('No one was tracked. Stand where the camera sees your whole body, then try again.'),
  'too-short': t('That set was too short to check. Do the whole set, then tap Finish set.'),
  'no-reps': t('No full reps were seen. Keep your whole body in the picture for the whole set.')
})
const WHY = () => ({
  wasm: t('This browser cannot run the form tracker.'),
  simd: t('This device is too old to run the form tracker.'),
  worker: t('This browser cannot run the form tracker.'),
  bitmap: t('This browser cannot run the form tracker.')
})

function FormCheckSheet({ at, w, exId, pattern, title, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const p = patternOf(pattern)
  const sup = poseSupport()
  const unit = heightUnitFor(S.unit)
  const known = heightOf(S)
  const [preset, setPreset] = useState('auto')
  const [heightIn, setHeightIn] = useState(heightText(known, unit))
  const [phase, setPhase] = useState('setup')    // setup | busy | live | done | error
  const [progress, setProgress] = useState([0, 1])
  const [out, setOut] = useState(null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [detail, setDetail] = useState('')   // the raw reason, for a bug report; never contains the video
  const cam = useRef(null)
  const lib = useRef(null)
  const ctl = useRef(null)
  const url = useRef(null)
  const gone = useRef(false)

  // StrictMode runs an effect, its cleanup and the effect again; the flag has to come back.
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      ctl.current?.abort()
      if (url.current) URL.revokeObjectURL(url.current)
    }
  }, [])

  const heightCm = parseHeight(heightIn, unit)
  const heightBad = heightIn.trim() !== '' && heightCm == null

  const onFile = async ev => {
    const file = ev.target.files && ev.target.files[0]
    ev.target.value = ''
    if (!file) return
    if (heightCm != null && heightCm !== known) update(s => { s.heightCm = heightCm })
    setPhase('busy'); setProgress([0, 1]); setError(''); setDetail('')
    let stage = 'video'
    ctl.current = new AbortController()
    let loaded = null
    try {
      loaded = await loadVideo(file)
      if (gone.current) { URL.revokeObjectURL(loaded.url); return }
      if (loaded.video.duration > MAX_CLIP_SEC + 1) {
        URL.revokeObjectURL(loaded.url)
        setError(t('That clip is longer than {0} seconds. Film a single set.', MAX_CLIP_SEC)); setPhase('error'); return
      }
      stage = 'tracker'
      const run = await runFormCheck({
        video: loaded.video, preset: preset === 'auto' ? autoClipPreset(readSpeed()) : preset, pattern, heightCm: heightCm ?? known, base: import.meta.env.BASE_URL + 'pose/',
        limits: limitsOf(S, pattern),
        onProgress: (a, b) => { if (!gone.current) setProgress([a, b]) }, signal: ctl.current.signal, analyseVideo
      })
      if (gone.current) { URL.revokeObjectURL(loaded.url); return }
      if (!run.result.ok) { URL.revokeObjectURL(loaded.url); setError(ERRORS()[run.result.reason] || ERRORS().failed); setPhase('error'); return }
      url.current = loaded.url
      setOut({ ...run.result, video: { url: loaded.url, frames: run.analysis.frames } })
      setPhase('done')
    } catch (e) {
      if (loaded && !url.current) URL.revokeObjectURL(loaded.url)
      if (gone.current || e?.name === 'AbortError') return
      console.error('form check failed', stage, e)
      setDetail(`${stage}: ${(e?.name && e.name !== 'Error' ? e.name + ': ' : '')}${String(e?.message || e).slice(0, 160)}`)
      setError(e?.message === 'unreadable' || e?.message === 'undecodable' ? ERRORS()[e.message] : ERRORS().failed)
      if (e?.message === 'undecodable') setDetail('')
      setPhase('error')
    }
  }

  const startLive = () => {
    if (heightCm != null && heightCm !== known) update(s => { s.heightCm = heightCm })
    setError(''); setDetail(''); setPhase('live')
  }
  // The live coach's result reads and saves like a filmed one; there is no video to replay.
  const onLive = result => {
    if (gone.current) return
    if (!result.ok) { setError(LIVE_ERRORS()[result.reason] || ERRORS().failed); setPhase('error'); return }
    setOut({ ...result, video: null })
    setPhase('done')
  }

  const save = () => {
    let res
    update(s => { res = w ? attachSavedFormCheck(s, w, at, out.record) : attachFormCheck(s, at, out.record) })
    if (res === 'added' || res === 'replaced') { toast(t('Form check saved with this set')); setSaved(true) }
    else if (res === 'full') toast(t('That workout already has as many form checks as it can hold.'))
    else { toast(t('That set is gone.')); close() }
  }

  const earlier = out ? earlierChecks(S, exId, out.record.at) : []
  const trend = out ? trendOf(out.record, earlier) : null

  if (!sup.ok) return <div className="fc-sheet"><h3>{title}</h3><div className="fc-warn"><Icon name="info" /><span>{WHY()[sup.why]}</span></div></div>

  if (phase === 'busy') return <div className="fc-sheet" aria-busy="true">
    <h3>{t('Checking your form')}</h3>
    <div className="fc-progress" role="progressbar" aria-valuemin={0} aria-valuemax={progress[1]} aria-valuenow={progress[0]}><span style={{ width: Math.round(100 * progress[0] / Math.max(1, progress[1])) + '%' }} /></div>
    <div className="muted small">{t('Tracking your body on this device. The video is not uploaded.')}</div>
    <Button onClick={() => { ctl.current?.abort(); setPhase('setup') }}>{t('Cancel')}</Button>
  </div>

  if (phase === 'live') return <div className="fc-sheet">
    <h3>{title}</h3>
    <LiveCheck pattern={pattern} heightCm={heightCm ?? known} limits={limitsOf(S, pattern)} base={import.meta.env.BASE_URL + 'pose/'}
      onDone={onLive} onCancel={() => setPhase('setup')} />
  </div>

  if (phase === 'done' && out) return <div className="fc-sheet">
    <h3>{title}</h3>
    <FormCheckResults record={out.record} video={out.video} detail={out.detail} trend={trend}>
      {saved && <CoachReportCard at={out.record.at} />}
    </FormCheckResults>
    <div className="fc-actions">
      {saved
        ? <Button variant="primary" icon="check" onClick={close}>{t('Done')}</Button>
        : <Button variant="primary" icon="check" onClick={save}>{t('Save to this set')}</Button>}
      {!saved && <Button onClick={() => { URL.revokeObjectURL(url.current); url.current = null; setOut(null); setPhase('setup') }}>{out.record.live ? t('Check another set') : t('Check another clip')}</Button>}
    </div>
    <div className="muted small fc-note">{saved ? t('Only the scores are kept. The video and the tracking are dropped when you close this.') : t('Only the scores are saved. The video and the tracking are dropped when you close this.')}</div>
  </div>

  return <div className="fc-sheet">
    <h3>{title}</h3>
    <div className="fc-hint"><Icon name="info" /><span>{p.view.best === 'front' ? t('Film from the front with your whole body in the frame.') : t('Film from the side with your whole body in the frame.')} {t('Do the whole set, then stop.')}</span></div>
    <div>
      <div className="muted small" style={{ marginBottom: 6 }}>{t('Quality')}</div>
      <Segmented value={preset} onChange={setPreset} options={[{ value: 'auto', label: t('Auto') }, { value: 'best', label: t('Best') }, { value: 'faster', label: t('Faster') }]} />
      <div className="muted small fc-note">{preset === 'auto' ? t('Picks Best or Faster from how quickly this device tracked before.') : preset === 'best' ? t('Looks at every frame. Slower, most accurate.') : t('Looks at fewer frames. Quicker on older phones.')}</div>
    </div>
    {known == null && <div className="fc-height">
      <label htmlFor="fc-height">{t('Your height')}</label>
      <TextField id="fc-height" inputMode="decimal" value={heightIn} onChange={e => setHeightIn(e.target.value)} aria-invalid={heightBad} />
      <span>{unit === 'in' ? t('in') : t('cm')}</span>
    </div>}
    {heightBad && <div className="small" style={{ color: 'var(--red)' }}>{t('Enter a height between 100 and 250 cm.')}</div>}
    {known == null && <div className="muted small fc-note">{t('Used once to measure distances in centimetres. It stays on this device.')}</div>}
    {phase === 'error' && <div className="fc-warn" role="alert"><Icon name="info" /><span>{error}{detail && <small className="fc-detail">{detail}</small>}</span></div>}
    <div className="fc-actions">
      <Button variant="primary" icon="camera" disabled={heightBad} onClick={() => cam.current?.click()}>{t('Record a set')}</Button>
      <Button icon="image" disabled={heightBad} onClick={() => lib.current?.click()}>{t('Choose from your videos')}</Button>
    </div>
    {liveSupported() && <div className="fc-live-offer">
      <Button icon="personCircle" disabled={heightBad} onClick={startLive} data-live-start>{t('Live coach')}</Button>
      <div className="muted small fc-note">{t('Counts your reps and calls out what to fix as you go. Prop the phone up first.')}</div>
    </div>}
    <input ref={cam} type="file" accept="video/*" capture="environment" hidden onChange={onFile} />
    <input ref={lib} type="file" accept="video/*" hidden onChange={onFile} />
    <div className="muted small fc-note"><Icon name="lock" /> {t('Your video stays on this device. It is never uploaded or saved.')}</div>
    {hasLimits(pattern) && <Button size="sm" variant="ghost" icon="slider" onClick={() => limitsSheet(pattern)}>{Object.keys(limitsOf(S, pattern)).length ? t('Change your limits') : t('Change the limits')}</Button>}
  </div>
}
