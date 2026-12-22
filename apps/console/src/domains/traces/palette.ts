import { Option } from "effect"

const SPAN_BAR_PALETTE = [
  "var(--watchpost-trace-palette-0)",
  "var(--watchpost-trace-palette-1)",
  "var(--watchpost-trace-palette-2)",
  "var(--watchpost-trace-palette-3)",
  "var(--watchpost-trace-palette-4)",
  "var(--watchpost-trace-palette-5)",
  "var(--watchpost-trace-palette-6)",
  "var(--watchpost-trace-palette-7)",
  "var(--watchpost-trace-palette-8)",
  "var(--watchpost-trace-palette-9)",
  "var(--watchpost-trace-palette-10)",
  "var(--watchpost-trace-palette-0)",
  "var(--watchpost-trace-palette-1)",
  "var(--watchpost-trace-palette-2)",
  "var(--watchpost-trace-palette-3)",
  "var(--watchpost-trace-palette-4)",
  "var(--watchpost-trace-palette-5)",
  "var(--watchpost-trace-palette-6)",
] as const

const letterIndex = (letter: string): number => {
  const index = "abcdefghijklmnopqrstuvwxyz".indexOf(letter)
  return index <= 0 ? 0 : index
}

export const spanBarColor = (op: Option.Option<string>): string => {
  const input = Option.getOrNull(op)
  if (input === null || input.length < 3) return SPAN_BAR_PALETTE[4]
  if (input === "default") return SPAN_BAR_PALETTE[4]
  if (input === "transaction") return SPAN_BAR_PALETTE[8]
  if (input === "http") return SPAN_BAR_PALETTE[10]
  if (input === "db") return SPAN_BAR_PALETTE[17]
  const index =
    (letterIndex(input[0] ?? "") +
      letterIndex(input[1] ?? "") +
      letterIndex(input[2] ?? "") +
      letterIndex(input[3] ?? "")) %
    SPAN_BAR_PALETTE.length
  return SPAN_BAR_PALETTE[index] ?? SPAN_BAR_PALETTE[0]
}
