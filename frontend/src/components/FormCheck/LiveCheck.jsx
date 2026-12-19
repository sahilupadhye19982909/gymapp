// The live coach (README, Form check: real-time): the camera with your skeleton drawn on it, help
// to frame yourself before the set (whole body in view, the right distance, the right side to
// the camera), a countdown, then a rep counter that gives each rep its score and the one thing to
// fix, on screen and out loud. "Finish set" runs the full analysis on what was tracked and hands
// the result to the sheet, where it is read and saved like a filmed clip. No video is recorded:
// only the 33 points of each frame are held, in memory, until the sheet closes.
//
// Made to be used from a few metres away, by ear, by eye or with a screen reader: the set can end
// on its own when you stop (hands-free), the voice can say everything, only the fixes or just the
// count, every rep is also told to a screen reader when the voice is off, a score is shown with a
// word and not by colour alone, and the screen says (and the voice says, once) when the tracker has
// lost you or cannot keep up, so a set is not quietly scored on too little.
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store/useStore.js'
import { t } from '../../lib/i18n.js'
import { speak, speechSupported, voiceOpts } from '../../lib/speech.js'
import { requestWakeLock, releaseWakeLock } from '../../lib/wakelock.js'
import { isMirrored } from '../../lib/camera-overlay.js'
import { startLiveTracking } from '../../lib/pose/live.ts'
import { liveModel, readSpeed } from '../../lib/pose/device-speed.ts'
import { drawSkeleton } from '../../lib/pose/draw.ts'
import { LiveCoach, repWords, LIVE_MAX_SEC, AUTO_END_WARN, Preroll, TrackingWatch } from '../../lib/form/live-coach.ts'
import { framingOf, FramingWatch, inView } from '../../lib/form/framing.ts'
import { readLivePrefs, writeLivePrefs } from '../../lib/form/live-prefs.ts'
import { patternOf } from '../../lib/form/patterns/index.ts'
import { Button, Segmented, Switch } from '../ui.jsx'
import Icon from '../Icon.jsx'
import { tone, toneWord } from './RepStrip.jsx'
import './form-check.css'

export const COUNTDOWN = 3

/** Whether this browser or WebView can show the live camera at all. */
export const liveSupported = () => typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function'

const ISSUE = () => ({
  'no-person': t('Step into the picture.'),
  'not-whole': t('Get your whole body in the picture, head to feet.'),
  'too-far': t('Come a little closer to the phone.'),
  'too-close': t('Step back from the phone a little.'),
  angle: t('Turn so the phone sees you from the side.'),
  'angle-front': t('Turn to face the phone.')
})
const TRACKING = () => ({
  lost: t('I cannot see you. Step back into the picture.'),
  slow: t('Tracking is slow on this device, so some reps may be missed. Close other apps, or film the set instead.')
})
/** Seconds after the last rep during which a lost body is still said out loud (mid-set); later it
 *  is most likely the walk back to the phone, and only the screen says it. */
const SAY_LOST_WITHIN = 3
const CAMERA_ERROR = () => ({
  denied: t('The camera is blocked for openGym. Allow it in your settings, or film the set instead.'),
  unavailable: t('No camera could be opened here. Film the set instead.'),
  tracker: t('The live tracker could not start on this device. Film the set instead.')
})

/** `onDone(result)` gets the engine's result (ok or not) when the set is finished; `onCancel` goes back. */
export default function LiveCheck({ pattern, heightCm, limits, base, onDone, onCancel }) {
  const S = useStore(s => s.S)
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const [facing, setFacing] = useState('user')
  const [mirror, setMirror] = useState(true)
  const [phase, setPhase] = useState('starting')   // starting | framing | waiting | countdown | live | finishing | error
  const [error, setError] = useState(null)
  const [frame, setFrame] = useState({ ready: false, issue: 'no-person' })
  const [count, setCount] = useState(COUNTDOWN)
  const [reps, setReps] = useState([])
  const [secs, setSecs] = useState(0)
  const [prefs, setPrefs] = useState(readLivePrefs)
  const [info, setInfo] = useState(null)             // { delegate, model }
  const [track, setTrack] = useState(null)           // a TrackingWatch issue, or 'out' (the body left the picture mid-set)
  const [endsIn, setEndsIn] = useState(null)         // seconds until a hands-free set ends, while it counts down
  const [heard, setHeard] = useState('')             // the last rep, for a screen reader when the voice is off
  const primary = useRef(null)
  const p = patternOf(pattern)
  const wantFront = p.view.best === 'front'
  const canSpeak = speechSupported()
  const voice = canSpeak && prefs.voice
  const setPref = (k, v) => setPrefs(o => { const n = { ...o, [k]: v }; writeLivePrefs(n); return n })

  // What the frame callback reads without re-subscribing: the phase, the coach and the rest.
  const live = useRef({ phase: 'starting', coach: null, watch: new FramingWatch(1), inSet: new FramingWatch(1), health: new TrackingWatch(), preroll: new Preroll(), liveT0: 0, lastT: 0, frame, track: null, outSaid: false, endsIn: null })
  live.current.voice = voice
  live.current.prefs = prefs
  // The tracker calls the frame handler of the first render: anything it needs from later ones is read here.
  live.current.onDone = onDone
  const say = (text, queue = true) => { if (live.current.voice && text) void speak(text, { ...voiceOpts(S), queue }) }
  const go = ph => { live.current.phase = ph; setPhase(ph) }

  // The button that matters next takes the focus, so a keyboard or a screen reader lands on it.
  useEffect(() => { if (phase === 'framing' || phase === 'live') primary.current?.focus?.() }, [phase])

  // The camera and the tracker; again when the camera is flipped.
  useEffect(() => {
    let stream = null, tracker = null, stopped = false
    const v = videoRef.current
    go('starting'); setError(null)
    ;(async () => {
      if (!liveSupported()) { setError('unavailable'); go('error'); return }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      } catch (e) {
        if (!stopped) { setError(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'denied' : 'unavailable'); go('error') }
        return
      }
      if (stopped || !v) { stream.getTracks().forEach(tr => tr.stop()); return }
      const track = stream.getVideoTracks()[0]
      setMirror(isMirrored(track?.getSettings?.().facingMode, facing))
      v.srcObject = stream
      try { await v.play() } catch { /* muted inline video plays; onplaying covers the rest */ }
      try {
        tracker = await startLiveTracking({
          video: v, base, model: liveModel(readSpeed()),
          onFrame: f => onFrame(f, v),
          onError: e => console.error('live tracking', e)
        })
      } catch (e) {
        console.error('live tracker', e)
        if (!stopped) { setError('tracker'); go('error') }
        return
      }
      if (stopped) { void tracker.stop(); return }
      live.current.tracker = tracker
      setInfo({ delegate: tracker.delegate, model: tracker.model })
      go('framing')
    })().catch(e => {
      console.error('live camera', e)
      if (stream) stream.getTracks().forEach(tr => tr.stop())
      if (!stopped) { setError('unavailable'); go('error') }
    })
    return () => {
      stopped = true
      live.current.tracker = null
      if (tracker) void tracker.stop()
      if (stream) stream.getTracks().forEach(tr => tr.stop())
    }
  }, [facing]) // eslint-disable-line react-hooks/exhaustive-deps

  // The screen stays on while the coach watches.
  useEffect(() => { requestWakeLock(); return () => releaseWakeLock() }, [])

  function onFrame(f, v) {
    const L = live.current
    L.lastT = f.t
    const c = canvasRef.current
    if (c && v.videoWidth) {
      if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight }
      const g = c.getContext('2d')
      if (g) {
        g.clearRect(0, 0, c.width, c.height)
        if (f.found) drawSkeleton(g, f.lm, c.width, c.height)
      }
    }
    L.health.see(f.t, f.found)
    const framed = framingOf(f.found, f.lm, v.videoWidth, v.videoHeight, pattern)
    if (L.phase === 'framing' || L.phase === 'waiting') {
      const fr = L.watch.see(f.t, framed)
      if (fr.ready !== L.frame.ready || fr.issue !== L.frame.issue) { L.frame = fr; setFrame(fr) }
      showTrack(L.health.issue === 'slow' ? 'slow' : null)
      if (L.phase === 'waiting' && fr.ready) countdown()
    } else if (L.phase === 'countdown') {
      L.preroll.add({ t: f.t, found: f.found, lm: f.lm, wl: f.wl })
    } else if (L.phase === 'live' && L.coach) {
      L.coach.push({ t: f.t - L.liveT0, found: f.found, lm: f.lm, wl: f.wl }, inView(framed))
      const told = L.coach.update(Date.now())
      if (told.length) {
        setReps(r => [...r, ...told])
        const detail = L.prefs.detail
        for (const r of told) say(repWords(r, t, detail))
        // A screen reader hears every rep in full; with the voice on it would only talk over it.
        if (!L.voice) setHeard(told.map(r => repWords(r, t, 'all')).join(' '))
      }
      // Out of the picture mid-set: the numbers would be guessed, so say so (once per time).
      const held = L.inSet.see(f.t, framed)
      const out = L.health.issue === 'lost' || (!!held.issue && !inView({ issue: held.issue }))
      if (out && !L.outSaid && (L.coach.count === 0 || L.coach.idle < SAY_LOST_WITHIN)) { L.outSaid = true; say(TRACKING().lost) }
      if (!out) L.outSaid = false
      showTrack(out ? 'out' : L.health.issue)
      const s = Math.floor(L.coach.seconds)
      setSecs(prev => (prev === s ? prev : s))
      const left = L.prefs.handsFree ? L.coach.endsIn : null
      const shown = left != null && left <= AUTO_END_WARN ? Math.ceil(left) : null
      if (shown !== L.endsIn) { L.endsIn = shown; setEndsIn(shown) }
      if (L.coach.full) void finish()
      else if (L.prefs.handsFree && L.coach.endDue) void finish(true)
    }
  }
  function showTrack(issue) { const L = live.current; if (issue !== L.track) { L.track = issue; setTrack(issue) } }

  function countdown() {
    go('countdown')
    let n = COUNTDOWN
    setCount(n)
    say(String(n), false)
    const step = () => {
      n--
      if (n > 0) { setCount(n); say(String(n), false); live.current.timer = setTimeout(step, 1000); return }
      const L = live.current
      L.coach = new LiveCoach({ pattern, width: videoRef.current.videoWidth, height: videoRef.current.videoHeight, model: L.tracker?.model || 'lite', heightCm, limits })
      // The last second of the countdown joins the set: a rep begun on "1" is counted whole.
      const pre = L.preroll.take()
      L.liveT0 = pre.length ? pre[0].t : L.lastT
      for (const f of pre) L.coach.push({ ...f, t: f.t - L.liveT0 })
      L.outSaid = false; L.endsIn = null
      setReps([]); setSecs(0); setEndsIn(null); setHeard('')
      go('live')
      say(t('Go.'), false)
    }
    live.current.preroll.take()
    live.current.timer = setTimeout(step, 1000)
  }
  useEffect(() => () => clearTimeout(live.current.timer), [])

  async function finish(auto = false) {
    const L = live.current
    if (L.phase !== 'live') return
    go('finishing')
    if (auto) say(t('Set done.'), false)
    const result = L.coach.finish(Date.now())
    const how = { delegate: L.tracker?.delegate, model: L.tracker?.model }
    await L.tracker?.stop()
    L.onDone(result, how)
  }

  const issueText = frame.issue === 'angle' && wantFront ? ISSUE()['angle-front'] : ISSUE()[frame.issue]
  const lastRep = reps[reps.length - 1]
  const trackText = track === 'out' || track === 'lost' ? TRACKING().lost : track === 'slow' ? TRACKING().slow : null
  const setup = phase === 'framing' || phase === 'waiting' || phase === 'error'

  return <div className="fc-sheet fc-live" data-fc-live={phase}>
    <div className={'fc-stage fc-live-stage' + (mirror ? ' mirror' : '')}>
      <div className="fc-live-box">
        <video ref={videoRef} muted playsInline autoPlay aria-label={t('The camera, with your tracked skeleton')} />
        <canvas ref={canvasRef} aria-hidden="true" />
        {phase === 'countdown' && <div className="fc-live-count" aria-live="assertive">{count}</div>}
        {phase === 'live' && trackText && <div className={'fc-live-lost' + (track === 'slow' ? ' slow' : '')} data-live-track={track}><Icon name="warning" /><span>{trackText}</span></div>}
        {phase === 'live' && <div className="fc-live-hud">
          <div className="fc-live-reps"><b>{reps.length}</b><span>{t('reps')}</span></div>
          {lastRep && track !== 'out' && track !== 'lost' && <div key={lastRep.n} className={'fc-live-rep ' + tone(lastRep.score)} data-live-rep={lastRep.n}>
            <b>{lastRep.score}</b>
            <span><strong><Icon name={lastRep.fault ? 'info' : 'checkCircle'} /> {toneWord(lastRep.score)}</strong> {lastRep.fault ? t(lastRep.fault.cue) : t('Good.')}</span>
          </div>}
        </div>}
      </div>
    </div>
    <div className="vh" aria-live="polite" aria-atomic="true" data-live-heard>{heard}</div>

    {phase === 'error' && <div className="fc-warn" role="alert"><Icon name="info" /><span>{CAMERA_ERROR()[error] || CAMERA_ERROR().unavailable}</span></div>}
    {phase === 'starting' && <div className="muted small" aria-busy="true">{t('Starting the camera and the tracker…')}</div>}

    {(phase === 'framing' || phase === 'waiting') && <div className={'fc-live-frame' + (frame.ready ? ' ok' : '')} role="status" data-framing={frame.ready ? 'ready' : frame.issue}>
      <Icon name={frame.ready ? 'checkCircle' : 'info'} />
      <span>{frame.ready ? t('You are in the picture. Ready when you are.') : issueText}</span>
    </div>}
    {phase === 'waiting' && <div className="muted small">{t('The countdown starts as soon as you are in the picture.')}</div>}
    {setup && track === 'slow' && <div className="fc-warn" role="status" data-live-track="slow"><Icon name="warning" /><span>{TRACKING().slow}</span></div>}
    {phase === 'live' && trackText && <div className="vh" role="alert">{trackText}</div>}
    {phase === 'live' && endsIn != null && <div className="fc-live-ends" role="status" data-live-ends={endsIn}>{t('The set ends in {0} s. Do another rep to keep going.', endsIn)}</div>}
    {phase === 'live' && <div className="muted small">{prefs.handsFree
      ? t('{0} s of {1} s. The set ends on its own when you stop, or tap Finish set.', secs, LIVE_MAX_SEC)
      : t('{0} s of {1} s. Finish the set, then tap Finish set.', secs, LIVE_MAX_SEC)}</div>}
    {phase === 'live' && reps.length > 0 && <ol className="fc-reps fc-live-list" aria-label={t('Reps so far')}>
      {reps.map(r => <li key={r.n} className={'fc-chip ' + tone(r.score)} aria-label={t('Rep {0}: {1} out of 100', r.n, r.score) + '. ' + (r.fault ? t(r.fault.cue) : t('Good.'))}>
        <small aria-hidden="true">{r.n}</small><b aria-hidden="true">{r.score}</b>
      </li>)}
    </ol>}

    <div className="fc-actions">
      {phase === 'framing' && <Button ref={primary} variant="primary" icon="play" onClick={() => (frame.ready ? countdown() : go('waiting'))}>{t('Start')}</Button>}
      {phase === 'waiting' && <Button variant="primary" icon="play" onClick={countdown}>{t('Start anyway')}</Button>}
      {phase === 'live' && <Button ref={primary} variant="primary" icon="stop" className="fc-live-finish" onClick={() => { void finish() }}>{t('Finish set')}</Button>}
      {phase === 'finishing' && <Button variant="primary" disabled aria-busy="true">{t('Checking your form')}</Button>}
      <div className="fc-live-tools">
        {canSpeak && <Button size="sm" variant="ghost" icon={voice ? 'speaker' : 'bellSlash'} aria-pressed={voice} onClick={() => setPref('voice', !prefs.voice)}>{voice ? t('Voice on') : t('Voice off')}</Button>}
        {setup && <Button size="sm" variant="ghost" icon="repeat" onClick={() => setFacing(f => (f === 'user' ? 'environment' : 'user'))}>{t('Flip camera')}</Button>}
        {phase !== 'live' && phase !== 'finishing' && <Button size="sm" variant="ghost" onClick={onCancel}>{t('Back')}</Button>}
      </div>
    </div>
    {setup && phase !== 'error' && <div className="fc-live-opts" data-live-opts>
      {voice && <div className="fc-live-opt">
        <div className="muted small" id="fc-live-detail">{t('After each rep, say')}</div>
        <Segmented ariaLabelledby="fc-live-detail" value={prefs.detail} onChange={v => setPref('detail', v)}
          options={[{ value: 'all', label: t('Everything') }, { value: 'fixes', label: t('Count and fixes') }, { value: 'count', label: t('Count only') }]} />
      </div>}
      <div className="fc-live-opt fc-live-row">
        <span id="fc-live-hands">
          <span>{t('End the set on its own')}</span>
          <span className="muted small">{t('When you stop for a few seconds after a rep, so you need not walk to the phone.')}</span>
        </span>
        <Switch aria-labelledby="fc-live-hands" checked={prefs.handsFree} onChange={v => setPref('handsFree', v)} />
      </div>
    </div>}
    {info && <div className="muted small fc-note" data-live-info>{t('Tracking on this device ({0}, {1} model). Nothing is recorded or uploaded.', info.delegate === 'GPU' ? t('graphics chip') : t('processor'), info.model === 'full' ? t('full') : t('light'))}</div>}
  </div>
}
