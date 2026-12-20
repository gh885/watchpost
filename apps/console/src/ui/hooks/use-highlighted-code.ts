import { useQuery } from "@tanstack/react-query"
import * as React from "react"

import { type HighlightTheme, loadHighlighter } from "@/lib/highlighter.tsx"

export type HighlightedLine = {
  readonly key: string
  readonly content: React.ReactNode
}

function lineKeys(lines: readonly string[]): readonly string[] {
  const seen = new Map<string, number>()
  return lines.map((line) => {
    const count = seen.get(line) ?? 0
    seen.set(line, count + 1)
    return `${line}#${count}`
  })
}

export function useHighlightedCode(
  value: string,
  language: string,
  theme: HighlightTheme = "default",
): readonly HighlightedLine[] {
  const code = value.endsWith("\n") ? value.slice(0, -1) : value
  const { data: highlighter } = useQuery({
    queryKey: ["shiki-highlighter", language, theme] as const,
    queryFn: () => loadHighlighter(language, theme),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  })

  return React.useMemo(() => {
    const rawLines = code.split("\n")
    const keys = lineKeys(rawLines)
    const nodes =
      highlighter === undefined || highlighter === null ? rawLines : highlighter.highlight(code)
    return nodes.map((content, index) => ({
      key: keys[index] ?? `#${index}`,
      content,
    }))
  }, [code, highlighter])
}
