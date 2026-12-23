import type { Frame } from "@watchpost/events/interfaces"
import { Option, Predicate } from "effect"

import { scrubEvent } from "./scrub/scrub.ts"
import { MAX_FIELD_LENGTH, cleanNonEmpty, clip, present, sanitize } from "./text.ts"

const MAX_FRAMES = 100
const CONTEXT_LINE_LENGTH = 256
const MAX_CONTEXT_LINES = 5
export const VENDOR_MARKERS = [
  "node_modules/",
  "node:",
  "webpack/bootstrap",
  "<anonymous>",
] as const

const scrubVars = (vars: Readonly<Record<string, unknown>>): Record<string, unknown> => {
  const scrubbed = scrubEvent({ vars }).vars
  return Predicate.isObject(scrubbed) ? scrubbed : {}
}

const trimRoot = (path: string, projectRoot: string): string => {
  const root = projectRoot.replaceAll("\\", "/").replace(/\/+$/u, "")
  return root !== "" && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path
}

export const normalizeFramePath = (
  path: Option.Option<string>,
  projectRoot: Option.Option<string>,
): Option.Option<string> =>
  Option.filter(
    Option.map(path, (value) => {
      const slashed = value.replaceAll("\\", "/").replace(/^file:\/\//u, "")
      return Option.isSome(projectRoot) ? trimRoot(slashed, projectRoot.value) : slashed
    }),
    (value) => value !== "",
  )

const cleanLines = (lines: readonly string[]): readonly string[] =>
  lines.slice(0, MAX_CONTEXT_LINES).map((line) => clip(line, CONTEXT_LINE_LENGTH))

const normalizeFrame = (frame: Frame, projectRoot: Option.Option<string>): Frame => {
  const filename = normalizeFramePath(Option.fromUndefinedOr(frame.filename), projectRoot)
  const absPath = normalizeFramePath(Option.fromUndefinedOr(frame.abs_path), projectRoot)
  const location = Option.orElse(filename, () => absPath)
  const inApp =
    Option.isSome(location) && VENDOR_MARKERS.some((marker) => location.value.includes(marker))
      ? Option.some(false)
      : Option.fromUndefinedOr(frame.in_app)
  const rawFunction = Option.map(Option.fromUndefinedOr(frame.raw_function), sanitize)
  return {
    ...present("filename", filename),
    ...present("abs_path", absPath),
    ...present(
      "function",
      Option.filter(
        Option.map(Option.fromUndefinedOr(frame.function), sanitize),
        (value) => value !== "" && value !== "?",
      ),
    ),
    ...present(
      "raw_function",
      Option.filter(rawFunction, (value) => value !== "" && value !== "?"),
    ),
    ...present("module", cleanNonEmpty(Option.fromUndefinedOr(frame.module), MAX_FIELD_LENGTH)),
    ...present("package", cleanNonEmpty(Option.fromUndefinedOr(frame.package), MAX_FIELD_LENGTH)),
    ...present("platform", cleanNonEmpty(Option.fromUndefinedOr(frame.platform), MAX_FIELD_LENGTH)),
    ...present(
      "lineno",
      Option.filter(Option.fromUndefinedOr(frame.lineno), (v) => v > 0),
    ),
    ...present(
      "colno",
      Option.filter(Option.fromUndefinedOr(frame.colno), (v) => v >= 0),
    ),
    ...present("in_app", inApp),
    ...present("symbolicated", Option.fromUndefinedOr(frame.symbolicated)),
    ...present("vars", Option.map(Option.fromUndefinedOr(frame.vars), scrubVars)),
    ...present(
      "context_line",
      Option.map(Option.fromUndefinedOr(frame.context_line), (v) => clip(v, CONTEXT_LINE_LENGTH)),
    ),
    ...present("pre_context", Option.map(Option.fromUndefinedOr(frame.pre_context), cleanLines)),
    ...present("post_context", Option.map(Option.fromUndefinedOr(frame.post_context), cleanLines)),
  }
}

export const normalizeFrames = (
  frames: readonly Frame[],
  projectRoot: Option.Option<string>,
): readonly Frame[] =>
  frames
    .slice(-MAX_FRAMES)
    .map((frame) => normalizeFrame(frame, projectRoot))
    .filter((frame) => frame.filename !== undefined || frame.abs_path !== undefined)
