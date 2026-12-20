import { useQuery } from "@tanstack/react-query"
import * as React from "react"

import { type HighlightTheme, loadHighlighter } from "@/lib/highlighter.tsx"

export function useHighlightedCode(
  value: string,
  language: string,
  theme: HighlightTheme = "default",
): readonly React.ReactNode[] {
  const code = value.endsWith("\n") ? value.slice(0, -1) : value
  const { data: highlighter } = useQuery({
    queryKey: ["shiki-highlighter", language, theme] as const,
    queryFn: () => loadHighlighter(language, theme),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  })

  return React.useMemo(() => {
    if (highlighter === undefined || highlighter === null) {
      return code.split("\n")
    }
    return highlighter.highlight(code)
  }, [code, highlighter])
}
