import type { ReactNode } from "react"

import { occurrenceKeys } from "#/shared/lib/array.ts"
import { useHighlightedCode } from "@/hooks/use-highlighted-code.ts"

export function useHighlightedLines(
  code: string,
  language: string,
): {
  readonly lines: readonly ReactNode[]
  readonly keys: readonly string[]
} {
  const lines = useHighlightedCode(code, language, "sentry")
  return { lines, keys: occurrenceKeys(code.split("\n"), (line) => line) }
}
