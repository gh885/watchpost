import { ArtifactStore, loadBundle } from "@watchpost/artifacts/service"
import { normalizeFramePath } from "@watchpost/events"
import type { Event, ProjectEvent, RawEvent } from "@watchpost/events/interfaces"
import { Effect, Option, Schema } from "effect"

import {
  type BundleLookup,
  type BundleSource,
  type DebugImage,
  isSymbolicated,
  type SymbolicationIssue,
  symbolicateStacktrace,
} from "./symbolication/index.ts"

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

const symbolicateValues = (event: Event, images: readonly DebugImage[], lookup: BundleLookup) => {
  if (event.exception === undefined) return { event, issues: [] as readonly SymbolicationIssue[] }
  const issues: SymbolicationIssue[] = []
  const values = event.exception.values.map((value) => {
    const frames = value.stacktrace?.frames
    if (frames === undefined) return value
    const result = symbolicateStacktrace(frames, images, lookup)
    issues.push(...result.issues)
    const symbolicated = { ...value, stacktrace: { frames: result.frames } }
    return result.frames.some(isSymbolicated)
      ? { ...symbolicated, raw_stacktrace: value.raw_stacktrace ?? { frames } }
      : symbolicated
  })
  return { event: { ...event, exception: { ...event.exception, values } }, issues }
}

export const symbolicateEvent = Effect.fn("worker.symbolicateEvent")(function* (
  input: ProjectEvent,
  projectRoot: Option.Option<string>,
) {
  const images = debugImages(input.raw, projectRoot)
  const artifacts = yield* ArtifactStore
  const bundles = yield* artifacts.bundlesForDebugIds(input.project_id, [
    ...new Set(images.map((image) => image.debugId)),
  ])
  const sources = new Map<string, BundleSource>()
  for (const { debugId, content } of bundles) {
    if (sources.has(debugId)) continue
    const loaded = loadBundle(content)
    if (Option.isSome(loaded)) sources.set(debugId, loaded.value)
  }
  const result = symbolicateValues(input.event, images, (id) =>
    Option.fromUndefinedOr(sources.get(id)),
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
