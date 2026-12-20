import type { ReactNode } from "react"

import { useHighlightedCode } from "@/hooks/use-highlighted-code.ts"

const lineKeys = (lines: readonly string[]): readonly string[] => {
  const occurrences = new Map<string, number>()
  return lines.map((line) => {
    const count = occurrences.get(line) ?? 0
    occurrences.set(line, count + 1)
    return `${line}:${count}`
  })
}

export function useHighlightedLines(
  code: string,
  language: string,
): {
  readonly lines: readonly ReactNode[]
  readonly keys: readonly string[]
} {
  const lines = useHighlightedCode(code, language, "sentry")
  return { lines, keys: lineKeys(code.split("\n")) }
}
