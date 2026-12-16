// Story mode: the moment a set beats a record in the middle of a workout (views/Workout.jsx
// cheerRecord, with the module on). One overlay, laid over the screen for a moment and gone on its
// own; a second record while it shows starts it again. It takes no tap and moves no focus, and the
// word is announced the way the app's other short notes are. The look is in components/Story.css.
export const BURST_MS = 1300

let timer: ReturnType<typeof setTimeout> | null = null

/** Shows `word` (already translated) over the screen for BURST_MS. */
export function storyBurst(word: string): void {
  if (typeof document === 'undefined' || !document.body) return
  document.querySelector('.story-burst')?.remove()
  if (timer) clearTimeout(timer)
  const el = document.createElement('div')
  el.className = 'story-burst'
  el.setAttribute('role', 'status')
  const b = document.createElement('b')
  b.textContent = word
  el.appendChild(b)
  document.body.appendChild(el)
  timer = setTimeout(() => { el.remove(); timer = null }, BURST_MS)
}
