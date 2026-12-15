import { loadBundle } from "@watchpost/artifacts"
import { ArtifactStore } from "@watchpost/artifacts/service"
import type { Event, ProjectEvent, RawEvent } from "@watchpost/events/interfaces"
import {
  type BundleLookup,
  type BundleSource,
  type DebugImage,
  type SymbolicationIssue,
  symbolicateStacktrace,
} from "@watchpost/symbolication"
import { Effect, Option, Schema } from "effect"

type IssueRecord = {
  readonly type: string
  readonly data: { readonly filename?: string; readonly debug_id?: string }
}

const DebugImageSchema = Schema.Struct({
  type: Schema.optionalKey(Schema.String),
  code_file: Schema.optionalKey(Schema.String),
  debug_id: Schema.optionalKey(Schema.String),
})

const DebugMetaSchema = Schema.Struct({
  images: Schema.Array(DebugImageSchema),
})

const decodeDebugMeta = Schema.decodeUnknownOption(DebugMetaSchema)

const debugImages = (raw: RawEvent): readonly DebugImage[] => {
  const decoded = decodeDebugMeta(raw.debug_meta)
  if (Option.isNone(decoded)) return []
  return decoded.value.images.flatMap((image) =>
    image.type === "sourcemap" && image.code_file !== undefined && image.debug_id !== undefined
      ? [{ codeFile: image.code_file, debugId: image.debug_id.toLowerCase() }]
      : [],
  )
}

const symbolicateValues = (
  event: Event,
  images: readonly DebugImage[],
  lookup: BundleLookup,
): { readonly event: Event; readonly issues: readonly SymbolicationIssue[] } => {
  const exception = event.exception
  if (exception === undefined) return { event, issues: [] }
  const issues: SymbolicationIssue[] = []
  const values = exception.values.map((value) => {
    const frames = value.stacktrace?.frames
    if (frames === undefined) return value
    const result = symbolicateStacktrace(frames, images, lookup)
    issues.push(...result.issues)
    return { ...value, stacktrace: { frames: result.frames } }
  })
  return { event: { ...event, exception: { ...exception, values } }, issues }
}

const issueRecords = (issues: readonly SymbolicationIssue[]): readonly IssueRecord[] =>
  issues.map((issue) => ({
    type: issue.code,
    data: {
      ...Option.match(issue.filename, { onNone: () => ({}), onSome: (filename) => ({ filename }) }),
      ...Option.match(issue.debugId, {
        onNone: () => ({}),
        onSome: (debugId) => ({ debug_id: debugId }),
      }),
    },
  }))

const lookupFrom = (bundles: readonly { debugId: string; content: Uint8Array }[]): BundleLookup => {
  const sources = new Map<string, BundleSource>()
  for (const bundle of bundles) {
    if (sources.has(bundle.debugId)) continue
    const loaded = loadBundle(bundle.content)
    if (Option.isSome(loaded)) sources.set(bundle.debugId, loaded.value)
  }
  return (debugId) => Option.fromUndefinedOr(sources.get(debugId))
}

export const symbolicateEvent = Effect.fn("worker.symbolicateEvent")(function* (
  input: ProjectEvent,
) {
  const images = debugImages(input.raw)
  const artifacts = yield* ArtifactStore
  const bundles = yield* artifacts.bundlesForDebugIds(input.project_id, [
    ...new Set(images.map((image) => image.debugId)),
  ])
  const result = symbolicateValues(input.event, images, lookupFrom(bundles))
  if (result.issues.length === 0) return { ...input, event: result.event }
  const existing = Schema.is(Schema.Array(Schema.Unknown))(input.raw.errors) ? input.raw.errors : []
  return {
    ...input,
    event: result.event,
    raw: { ...input.raw, errors: [...existing, ...issueRecords(result.issues)] },
  }
})
