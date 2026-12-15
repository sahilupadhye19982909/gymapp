// The words of the universal checks, which live outside any pattern. The local `t` marks each
// English string for scripts/check-source-strings.mjs; the screens translate with the real t().
const t = <S extends string>(s: S): S => s

export const UNIVERSAL_TEXT: Record<string, { name: string; cue: string; cueSlow?: string }> = {
  'tempo-ecc': { name: t('Lowering speed'), cue: t('Slow down on the way down: take about two seconds.'), cueSlow: t('Do not crawl on the way down. Keep the lowering controlled but steady.') },
  'tempo-con': { name: t('Lifting speed'), cue: t('Do not rush the lift. Keep it smooth and controlled.'), cueSlow: t('Drive the weight up with intent. A slow grind can mean the load is too heavy.') },
  'rom-consistency': { name: t('Same range every rep'), cue: t('Move through the same range on every rep.') },
  symmetry: { name: t('Left and right match'), cue: t('Keep both sides even. Watch which side lags.') },
  dropoff: { name: t('Form holds to the last rep'), cue: t('Stop the set a rep earlier when your form starts to slip.') }
}
