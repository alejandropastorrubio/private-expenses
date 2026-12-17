/** Clean ticks (major units) covering 0..max. */
export function niceTicks(maxMajor: number) {
  if (maxMajor <= 0) return [0, 1]
  const raw = maxMajor / 3
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) ?? 10 * mag
  const ticks: number[] = []
  for (let v = 0; v < maxMajor + step; v += step) ticks.push(v)
  return ticks
}
