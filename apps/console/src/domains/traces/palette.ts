import { Option } from "effect"

const SPAN_BAR_PALETTE = [
  "#7553FF",
  "#5D3EB2",
  "#50219C",
  "#7C2282",
  "#B0009C",
  "#F0369A",
  "#FA6769",
  "#FF9838",
  "#FFD00E",
  "#BACE05",
  "#67C800",
  "#7553FF",
  "#5D3EB2",
  "#50219C",
  "#7C2282",
  "#B0009C",
  "#F0369A",
  "#FA6769",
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
