import type { StoredEvent } from "@watchpost/contract"

export type ExceptionValue = NonNullable<StoredEvent["event"]["exception"]>["values"][number]
export type Frame = NonNullable<ExceptionValue["stacktrace"]>["frames"][number]
export type FrameDisplay = "relevant" | "full"
export type FrameOrder = "newest" | "oldest"
export type FrameSource = "original" | "minified"

export type FrameRef = {
  readonly frame: Frame
  readonly id: string
}

export type StackBlock =
  | { readonly kind: "frame"; readonly ref: FrameRef; readonly id: string }
  | { readonly kind: "group"; readonly frames: readonly FrameRef[]; readonly id: string }

const LANGUAGE_BY_EXTENSION: Readonly<Record<string, string>> = {
  bash: "bash",
  cjs: "javascript",
  css: "css",
  html: "html",
  js: "javascript",
  json: "json",
  jsx: "jsx",
  md: "markdown",
  mjs: "javascript",
  py: "python",
  sh: "bash",
  sql: "sql",
  ts: "typescript",
  tsx: "tsx",
  yaml: "yaml",
  yml: "yaml",
}

export const languageOf = (path: string | undefined): string => {
  if (path === undefined) return "text"
  const clean = path.split(/[?#]/u)[0] ?? path
  const match = /\.([a-z0-9]+)$/iu.exec(clean)
  return match === null ? "text" : (LANGUAGE_BY_EXTENSION[match[1]?.toLowerCase() ?? ""] ?? "text")
}

export const formatValue = (value: unknown): string => {
  if (typeof value === "string") return value
  if (value === undefined) return ""
  if (value === null) return "null"
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return value.toString()
  }
  try {
    return JSON.stringify(value)
  } catch {
    return ""
  }
}

export const exceptionType = (value: ExceptionValue, unknown: string): string =>
  value.type ?? unknown

export const exceptionKey = (value: ExceptionValue): string =>
  `${value.type ?? ""}:${value.value ?? ""}:${value.mechanism?.type ?? ""}:${value.mechanism?.exception_id ?? ""}:${value.stacktrace?.frames.length ?? 0}:${value.raw_stacktrace?.frames.length ?? 0}`

export const frameLocation = (frame: Frame): string => {
  const file = frame.filename ?? frame.abs_path
  if (file === undefined) return frame.lineno === undefined ? "" : String(frame.lineno)
  const line = frame.lineno === undefined ? "" : `:${frame.lineno}`
  const column = frame.lineno !== undefined && frame.colno !== undefined ? `:${frame.colno}` : ""
  return `${file}${line}${column}`
}

export const stackFrames = (value: ExceptionValue, source: FrameSource): readonly Frame[] =>
  source === "minified" && value.raw_stacktrace !== undefined
    ? value.raw_stacktrace.frames
    : (value.stacktrace?.frames ?? [])

const frameRefs = (frames: readonly Frame[]): readonly FrameRef[] => {
  const seen = new Map<string, number>()
  return frames.map((frame) => {
    const base = `${frame.filename ?? frame.abs_path ?? ""}:${frame.lineno ?? ""}:${frame.colno ?? ""}:${frame.function ?? ""}`
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    return { frame, id: `${base}#${count}` }
  })
}

export const buildBlocks = (
  frames: readonly Frame[],
  display: FrameDisplay,
  order: FrameOrder,
): readonly StackBlock[] => {
  const refs = frameRefs(frames)
  const hasInApp = frames.some((frame) => frame.in_app === true)
  const visible = (frame: Frame, index: number): boolean =>
    display === "full" ||
    !hasInApp ||
    frame.in_app === true ||
    index === frames.length - 1 ||
    frames[index + 1]?.in_app === true
  const blocks: StackBlock[] = []
  let hidden: FrameRef[] = []
  const flush = () => {
    const [first] = hidden
    if (first === undefined) return
    blocks.push({ kind: "group", frames: hidden, id: `group-${first.id}` })
    hidden = []
  }
  frames.forEach((frame, index) => {
    const ref = refs.at(index)
    if (ref === undefined) return
    if (visible(frame, index)) {
      flush()
      blocks.push({ kind: "frame", ref, id: ref.id })
    } else {
      hidden.push(ref)
    }
  })
  flush()
  return order === "newest" ? blocks.toReversed() : blocks
}

export const stackTraceText = (
  values: readonly ExceptionValue[],
  source: FrameSource,
  order: FrameOrder,
  unknown: string,
): string =>
  values
    .flatMap((value) => {
      const frames = stackFrames(value, source)
      const ordered = order === "newest" ? frames.toReversed() : frames
      const header = [value.type, value.value]
        .filter((part): part is string => part !== undefined && part !== "")
        .join(": ")
      return [
        header === "" ? unknown : header,
        ...ordered.map(
          (frame) => `    at ${frame.function ?? "<anonymous>"} (${frameLocation(frame)})`,
        ),
      ]
    })
    .join("\n")
