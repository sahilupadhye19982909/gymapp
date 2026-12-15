// The person's height, kept in centimetres (S.heightCm) and shown in centimetres or inches by the
// profile's unit (lb shows inches). It scales the pixels of a clip to real distances.
export const HEIGHT_MIN_CM = 100
export const HEIGHT_MAX_CM = 250

/** Centimetres from what was typed, in `cm` or `in`; null if it is not a believable height. */
export function parseHeight(text, unit = 'cm') {
  const x = Number(String(text ?? '').replace(',', '.').trim())
  if (!Number.isFinite(x) || x <= 0) return null
  const cm = unit === 'in' ? x * 2.54 : x
  return cm >= HEIGHT_MIN_CM && cm <= HEIGHT_MAX_CM ? Math.round(cm * 10) / 10 : null
}

/** What the field shows for `cm`: whole centimetres, or inches to a tenth. */
export const heightText = (cm, unit = 'cm') =>
  typeof cm !== 'number' || !Number.isFinite(cm) ? '' : unit === 'in' ? String(Math.round((cm / 2.54) * 10) / 10) : String(Math.round(cm))

/** The unit the height is shown in for a profile whose weight unit is `weightUnit`. */
export const heightUnitFor = weightUnit => (weightUnit === 'lb' ? 'in' : 'cm')

/** A height worth using: a number in range, else null. */
export const heightOf = S => (typeof S?.heightCm === 'number' && S.heightCm >= HEIGHT_MIN_CM && S.heightCm <= HEIGHT_MAX_CM ? S.heightCm : null)
