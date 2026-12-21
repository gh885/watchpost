import type { Event, RawEvent } from "@watchpost/events/interfaces"

import {
  detectConsecutiveDbQueries,
  detectNPlusOneDbQueries,
  detectSlowDbQueries,
} from "./db-detectors.ts"
import { detectRenderBlockingAssets, detectUncompressedAssets } from "./frontend-detectors.ts"
import {
  detectConsecutiveHttp,
  detectLargeHttpPayloads,
  detectNPlusOneApiCalls,
} from "./http-detectors.ts"
import type { DetectedPerformanceProblem } from "./model.ts"
import { prepareTransaction } from "./span-utils.ts"

export { PERFORMANCE_GROUPING_STRATEGY } from "./model.ts"

export const detectPerformanceProblems = (
  event: Event,
  raw: RawEvent,
): readonly DetectedPerformanceProblem[] => {
  const prepared = prepareTransaction(event, raw)
  if (prepared.spans.length === 0) return []
  const detected = [
    ...detectSlowDbQueries(prepared),
    ...detectNPlusOneDbQueries(prepared),
    ...detectConsecutiveDbQueries(prepared),
    ...detectNPlusOneApiCalls(prepared),
    ...detectConsecutiveHttp(prepared),
    ...detectLargeHttpPayloads(prepared),
    ...detectRenderBlockingAssets(prepared),
    ...detectUncompressedAssets(prepared),
  ]
  const unique = new Map<string, DetectedPerformanceProblem>()
  for (const problem of detected) {
    const key = `${problem.type}:${problem.fingerprint}`
    if (!unique.has(key)) unique.set(key, problem)
  }
  return [...unique.values()]
}
