import type { Frame } from "@watchpost/events/interfaces"
import { Option } from "effect"

import { clip, present, sanitize } from "./text.ts"

const MAX_FRAMES = 100
const CONTEXT_LINE_LENGTH = 256
const MAX_CONTEXT_LINES = 5
const VENDOR_MARKERS = ["node_modules/", "node:", "<anonymous>"]

const trimRoot = (path: string, projectRoot: string): string => {
  const root = projectRoot.replaceAll("\\", "/").replace(/\/+$/u, "")
  return root !== "" && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path
}

const normalizePath = (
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
  const filename = normalizePath(Option.fromUndefinedOr(frame.filename), projectRoot)
  const absPath = normalizePath(Option.fromUndefinedOr(frame.abs_path), projectRoot)
  const location = Option.orElse(filename, () => absPath)
  const inApp =
    Option.isSome(location) && VENDOR_MARKERS.some((marker) => location.value.includes(marker))
      ? Option.some(false)
      : Option.fromUndefinedOr(frame.in_app)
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
      "lineno",
      Option.filter(Option.fromUndefinedOr(frame.lineno), (v) => v > 0),
    ),
    ...present(
      "colno",
      Option.filter(Option.fromUndefinedOr(frame.colno), (v) => v >= 0),
    ),
    ...present("in_app", inApp),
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
