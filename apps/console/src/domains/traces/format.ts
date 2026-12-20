import { numberFormat } from "#/shared/lib/format.ts"

const DURATION_UNITS = [
  { divisor: 86_400_000, unit: "d" },
  { divisor: 3_600_000, unit: "h" },
  { divisor: 60_000, unit: "m" },
  { divisor: 1000, unit: "s" },
] as const

const scaleDuration = (durationMs: number): { readonly value: number; readonly unit: string } => {
  for (const entry of DURATION_UNITS) {
    if (durationMs >= entry.divisor) {
      return { value: durationMs / entry.divisor, unit: entry.unit }
    }
  }
  return { value: durationMs, unit: "ms" }
}

export const formatTraceDuration = (
  durationMs: number,
  options?: {
    readonly locale?: string
    readonly padZero?: boolean
  },
): string => {
  const safeMs = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0
  const { value, unit } = scaleDuration(safeMs)
  if (options?.locale !== undefined) {
    return `${numberFormat(options.locale, { maximumFractionDigits: 2 }).format(value)} ${unit}`
  }
  if (safeMs === 0) return options?.padZero === true ? "0.00ms" : "0ms"
  return `${value.toFixed(2)}${unit}`
}
