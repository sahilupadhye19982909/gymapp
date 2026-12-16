// The live coach (README, Form check: real-time): the camera with your skeleton drawn on it, help
// to frame yourself before the set (whole body in view, the right distance, the right side to
// the camera), a countdown, then a rep counter that gives each rep its score and the one thing to
// fix, on screen and out loud. "Finish set" runs the full analysis on what was tracked and hands
// the result to the sheet, where it is read and saved like a filmed clip. No video is recorded:
// only the 33 points of each frame are held, in memory, until the sheet closes.
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store/useStore.js'
import { t } from '../../lib/i18n.js'
import { speak, speechSupported, voiceOpts } from '../../lib/speech.js'
import { requestWakeLock, releaseWakeLock } from '../../lib/wakelock.js'
import { isMirrored } from '../../lib/camera-overlay.js'
import { startLiveTracking } from '../../lib/pose/live.ts'
import { liveModel, readSpeed } from '../../lib/pose/device-speed.ts'
import { drawSkeleton } from '../../lib/pose/draw.ts'
import { LiveCoach, repWords, LIVE_MAX_SEC } from '../../lib/form/live-coach.ts'
import { framingOf, FramingWatch } from '../../lib/form/framing.ts'
import { patternOf } from '../../lib/form/patterns/index.ts'
import { Button } from '../ui.jsx'
import Icon from '../Icon.jsx'
import { tone } from './RepStrip.jsx'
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
  const [voice, setVoice] = useState(() => speechSupported())
  const [info, setInfo] = useState(null)             // { delegate, model }
  const p = patternOf(pattern)
  const wantFront = p.view.best === 'front'

  // What the frame callback reads without re-subscribing: the phase, the coach and the rest.
  const live = useRef({ phase: 'starting', coach: null, watch: new FramingWatch(1), liveT0: 0, lastT: 0, voice, frame })
  live.current.voice = voice
  // The tracker calls the frame handler of the first render: anything it needs from later ones is read here.
  live.current.onDone = onDone
  const say = (text, queue = true) => { if (live.current.voice && text) void speak(text, { ...voiceOpts(S), queue }) }
  const go = ph => { live.current.phase = ph; setPhase(ph) }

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
    if (L.phase === 'framing' || L.phase === 'waiting') {
      const fr = L.watch.see(f.t, framingOf(f.found, f.lm, v.videoWidth, v.videoHeight, pattern))
      if (fr.ready !== L.frame.ready || fr.issue !== L.frame.issue) { L.frame = fr; setFrame(fr) }
      if (L.phase === 'waiting' && fr.ready) countdown()
    } else if (L.phase === 'live' && L.coach) {
      L.coach.push({ t: f.t - L.liveT0, found: f.found, lm: f.lm, wl: f.wl })
      const told = L.coach.update(Date.now())
      if (told.length) {
        setReps(r => [...r, ...told])
        for (const r of told) say(repWords(r, t))
      }
      const s = Math.floor(L.coach.seconds)
      setSecs(prev => (prev === s ? prev : s))
      if (L.coach.full) void finish()
    }
  }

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
      L.liveT0 = L.lastT
      setReps([]); setSecs(0)
      go('live')
      say(t('Go.'), false)
    }
    live.current.timer = setTimeout(step, 1000)
  }
  useEffect(() => () => clearTimeout(live.current.timer), [])

  async function finish() {
    const L = live.current
    if (L.phase !== 'live') return
    go('finishing')
    const result = L.coach.finish(Date.now())
    const how = { delegate: L.tracker?.delegate, model: L.tracker?.model }
    await L.tracker?.stop()
    L.onDone(result, how)
  }

  const issueText = frame.issue === 'angle' && wantFront ? ISSUE()['angle-front'] : ISSUE()[frame.issue]
  const lastRep = reps[reps.length - 1]

  return <div className="fc-sheet fc-live" data-fc-live={phase}>
    <div className={'fc-stage fc-live-stage' + (mirror ? ' mirror' : '')}>
      <div className="fc-live-box">
        <video ref={videoRef} muted playsInline autoPlay aria-label={t('The camera, with your tracked skeleton')} />
        <canvas ref={canvasRef} aria-hidden="true" />
        {phase === 'countdown' && <div className="fc-live-count" aria-live="assertive">{count}</div>}
        {phase === 'live' && <div className="fc-live-hud">
          <div className="fc-live-reps" aria-live="polite"><b>{reps.length}</b><span>{t('reps')}</span></div>
          {lastRep && <div className="fc-live-rep" data-live-rep={lastRep.n}>
            <b className={tone(lastRep.score)}>{lastRep.score}</b>
            <span>{lastRep.fault ? t(lastRep.fault.cue) : t('Good.')}</span>
          </div>}
        </div>}
      </div>
    </div>

    {phase === 'error' && <div className="fc-warn" role="alert"><Icon name="info" /><span>{CAMERA_ERROR()[error] || CAMERA_ERROR().unavailable}</span></div>}
    {phase === 'starting' && <div className="muted small" aria-busy="true">{t('Starting the camera and the tracker…')}</div>}

    {(phase === 'framing' || phase === 'waiting') && <div className={'fc-live-frame' + (frame.ready ? ' ok' : '')} role="status" data-framing={frame.ready ? 'ready' : frame.issue}>
      <Icon name={frame.ready ? 'checkCircle' : 'info'} />
      <span>{frame.ready ? t('You are in the picture. Ready when you are.') : issueText}</span>
    </div>}
    {phase === 'waiting' && <div className="muted small">{t('The countdown starts as soon as you are in the picture.')}</div>}
    {phase === 'live' && <div className="muted small">{t('{0} s of {1} s. Finish the set, then tap Finish set.', secs, LIVE_MAX_SEC)}</div>}

    <div className="fc-actions">
      {phase === 'framing' && <Button variant="primary" icon="play" onClick={() => (frame.ready ? countdown() : go('waiting'))}>{t('Start')}</Button>}
      {phase === 'waiting' && <Button variant="primary" icon="play" onClick={countdown}>{t('Start anyway')}</Button>}
      {phase === 'live' && <Button variant="primary" icon="stop" onClick={() => { void finish() }}>{t('Finish set')}</Button>}
      {phase === 'finishing' && <Button variant="primary" disabled>{t('Checking your form')}</Button>}
      <div className="fc-live-tools">
        {speechSupported() && <Button size="sm" variant="ghost" icon={voice ? 'speaker' : 'bellSlash'} aria-pressed={voice} onClick={() => setVoice(v => !v)}>{voice ? t('Voice on') : t('Voice off')}</Button>}
        {(phase === 'framing' || phase === 'waiting' || phase === 'error') && <Button size="sm" variant="ghost" icon="repeat" onClick={() => setFacing(f => (f === 'user' ? 'environment' : 'user'))}>{t('Flip camera')}</Button>}
        {phase !== 'live' && phase !== 'finishing' && <Button size="sm" variant="ghost" onClick={onCancel}>{t('Back')}</Button>}
      </div>
    </div>
    {info && <div className="muted small fc-note" data-live-info>{t('Tracking on this device ({0}, {1} model). Nothing is recorded or uploaded.', info.delegate === 'GPU' ? t('graphics chip') : t('processor'), info.model === 'full' ? t('full') : t('light'))}</div>}
  </div>
}
