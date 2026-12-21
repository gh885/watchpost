import { Session } from "node:inspector/promises"
import { fileURLToPath } from "node:url"

export type CoverageSample = {
  readonly newEdges: number
  readonly totalEdges: number
}

export type CoverageTracker = {
  readonly sample: () => Promise<CoverageSample>
  readonly totalEdges: () => number
  readonly close: () => Promise<void>
}

const normalizeUrlPath = (rawUrl: string): string => {
  if (!rawUrl.startsWith("file://")) return rawUrl
  try {
    return fileURLToPath(rawUrl).replaceAll("\\", "/")
  } catch {
    return rawUrl
  }
}

export const createCoverageTracker = async (
  scopePrefixes: readonly string[],
): Promise<CoverageTracker> => {
  const normalizedScopes = scopePrefixes.map((prefix) => prefix.replaceAll("\\", "/"))
  const matchesScope = (rawUrl: string): boolean => {
    if (rawUrl === "" || rawUrl.startsWith("node:")) return false
    const path = normalizeUrlPath(rawUrl)
    return normalizedScopes.some((scope) => path.includes(scope))
  }

  const session = new Session()
  session.connect()
  await session.post("Profiler.enable")
  await session.post("Profiler.startPreciseCoverage", { callCount: false, detailed: true })

  const seen = new Set<string>()
  const scriptCache = new Map<string, boolean>()

  const isTracked = (url: string): boolean => {
    const cached = scriptCache.get(url)
    if (cached !== undefined) return cached
    const matched = matchesScope(url)
    scriptCache.set(url, matched)
    return matched
  }

  const sample = async (): Promise<CoverageSample> => {
    const { result } = await session.post("Profiler.takePreciseCoverage")
    let newEdges = 0
    for (const script of result) {
      if (!isTracked(script.url)) continue
      for (const fn of script.functions) {
        for (const range of fn.ranges) {
          if (range.count <= 0) continue
          const key = `${script.scriptId}:${range.startOffset}:${range.endOffset}`
          if (!seen.has(key)) {
            seen.add(key)
            newEdges += 1
          }
        }
      }
    }
    return { newEdges, totalEdges: seen.size }
  }

  const close = async (): Promise<void> => {
    try {
      await session.post("Profiler.stopPreciseCoverage")
      await session.post("Profiler.disable")
    } finally {
      session.disconnect()
    }
  }

  return {
    sample,
    totalEdges: () => seen.size,
    close,
  }
}
