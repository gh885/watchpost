const MAX_BRACE_EXPANSIONS = 16

const matchSimpleGlob = (text: string, pattern: string): boolean => {
  let ti = 0
  let pi = 0
  let starIdx = -1
  let matchIdx = 0

  while (ti < text.length) {
    const pc = pattern[pi]
    if (pc === "?" || pc === text[ti]) {
      ti += 1
      pi += 1
    } else if (pc === "*") {
      starIdx = pi
      matchIdx = ti
      pi += 1
    } else if (starIdx !== -1) {
      pi = starIdx + 1
      matchIdx += 1
      ti = matchIdx
    } else {
      return false
    }
  }

  while (pi < pattern.length && pattern[pi] === "*") pi += 1
  return pi === pattern.length
}

const expandBraces = (pattern: string): readonly string[] => {
  const open = pattern.indexOf("{")
  if (open === -1) return [pattern]
  const close = pattern.indexOf("}", open + 1)
  if (close === -1) return [pattern]
  const prefix = pattern.slice(0, open)
  const suffix = pattern.slice(close + 1)
  const options = pattern
    .slice(open + 1, close)
    .split(",")
    .slice(0, MAX_BRACE_EXPANSIONS)
  return options.map((choice) => `${prefix}${choice}${suffix}`)
}

const hasWildcards = (pattern: string): boolean =>
  pattern.includes("*") || pattern.includes("?") || pattern.includes("{")

const matchesGlob = (
  text: string,
  pattern: string,
  options?: { readonly substringLiteral?: boolean },
): boolean => {
  const trimmed = pattern.trim()
  if (trimmed === "") return false
  const haystack = text.toLowerCase()
  const needle = trimmed.toLowerCase()
  if (options?.substringLiteral === true && !hasWildcards(needle)) {
    return haystack.includes(needle)
  }
  return expandBraces(needle).some((expanded) => matchSimpleGlob(haystack, expanded))
}

export const matchesAnyGlob = (
  text: string,
  patterns: readonly string[],
  options?: { readonly substringLiteral?: boolean },
): boolean => patterns.some((pattern) => matchesGlob(text, pattern, options))
