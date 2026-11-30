export function quantize(value: number, step: number, min: number, max: number): number {
  const snapped = Math.round(value / step) * step
  return Math.min(max, Math.max(min, snapped))
}
