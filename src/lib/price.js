// Lesson prices are in Macedonian denars (MKD).
export function formatPrice(price, isMk = true) {
  const n = Number(price)
  if (!price || Number.isNaN(n) || n <= 0) return isMk ? 'По договор' : 'On request'
  return isMk ? `${n} ден.` : `${n} MKD`
}
