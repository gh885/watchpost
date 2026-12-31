import { normalizeFramePath } from "@watchpost/events"
import type { Event, ProjectEvent, RawEvent } from "@watchpost/events/interfaces"
import { Effect, Option, Schema } from "effect"

import type { SymbolicationCache } from "./symbolication/cache.ts"
import { type DebugImage, isSymbolicated, type SymbolicationIssue } from "./symbolication/model.ts"
import { type BundleResolution, symbolicateStacktraceWith } from "./symbolication/symbolicate.ts"

const BUNDLE_LOAD_CONCURRENCY = 4

const decodeDebugMeta = Schema.decodeUnknownOption(
  Schema.Struct({
    images: Schema.Array(
      Schema.Struct({
        type: Schema.optionalKey(Schema.String),
        code_file: Schema.optionalKey(Schema.String),
        debug_id: Schema.optionalKey(Schema.String),
      }),
    ),
  }),
)

const debugImages = (raw: RawEvent, projectRoot: Option.Option<string>): readonly DebugImage[] =>
  Option.match(decodeDebugMeta(raw.debug_meta), {
    onNone: () => [],
    onSome: ({ images }) =>
      images.flatMap((image) => {
        const codeFile = image.code_file
        const debugId = image.debug_id
        if (image.type !== "sourcemap" || codeFile === undefined || debugId === undefined) return []
        return [
          {
            codeFile: Option.getOrElse(
              normalizeFramePath(Option.some(codeFile), projectRoot),
              () => codeFile,
            ),
            debugId: debugId.toLowerCase(),
          },
        ]
      }),
  })

const symbolicateValues = (
  event: Event,
  images: readonly DebugImage[],
  resolve: (debugId: string) => BundleResolution,
) => {
  if (event.exception === undefined) return { event, issues: [] as readonly SymbolicationIssue[] }
  const issues: SymbolicationIssue[] = []
  const values = event.exception.values.map((value) => {
    const frames = value.stacktrace?.frames
    if (frames === undefined) return value
    const result = symbolicateStacktraceWith(frames, images, resolve)
    issues.push(...result.issues)
    const symbolicated = { ...value, stacktrace: { frames: result.frames } }
    return result.frames.some(isSymbolicated)
      ? { ...symbolicated, raw_stacktrace: value.raw_stacktrace ?? { frames } }
      : symbolicated
  })
  return { event: { ...event, exception: { ...event.exception, values } }, issues }
}

export const symbolicateEvent = Effect.fn("symbolication.symbolicateEvent")(function* (
  input: ProjectEvent,
  projectRoot: Option.Option<string>,
  cache: SymbolicationCache,
) {
  if (input.event.exception === undefined) return input
  const images = debugImages(input.raw, projectRoot)
  const uniqueDebugIds = [...new Set(images.map((image) => image.debugId))]
  const resolvedEntries = yield* Effect.forEach(
    uniqueDebugIds,
    (debugId) =>
      Effect.map(
        cache.get(input.project_id, debugId),
        (resolution) => [debugId, resolution] as const,
      ),
    { concurrency: BUNDLE_LOAD_CONCURRENCY },
  )
  const resolutions = new Map<string, BundleResolution>(resolvedEntries)
  const result = symbolicateValues(
    input.event,
    images,
    (id) => resolutions.get(id) ?? { kind: "bundle_missing" },
  )
  if (result.issues.length === 0) return { ...input, event: result.event }
  const existing = Schema.is(Schema.Array(Schema.Unknown))(input.raw.errors) ? input.raw.errors : []
  const added = result.issues.map((issue) => ({
    type: issue.code,
    data: {
      ...(Option.isSome(issue.filename) ? { filename: issue.filename.value } : {}),
      ...(Option.isSome(issue.debugId) ? { debug_id: issue.debugId.value } : {}),
    },
  }))
  return { ...input, event: result.event, raw: { ...input.raw, errors: [...existing, ...added] } }
})
