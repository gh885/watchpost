import type { Frame } from "@watchpost/events/interfaces"
import { Option } from "effect"

import { clip, sanitize } from "../text.ts"
import { normalizePath } from "./path.ts"

const UNKNOWN_FUNCTION = "?"

const CONTEXT_LINE_LENGTH = 256

const MAX_CONTEXT_LINES = 5
const VENDOR_MARKERS = ["node_modules/", "node:", "<anonymous>"]

const isVendor = (path: string): boolean =>
  VENDOR_MARKERS.some((marker) => path.startsWith(marker) || path.includes(marker))

const cleanFunction = (name: Option.Option<string>): Option.Option<string> =>
  Option.flatMap(name, (value) => {
    const text = sanitize(value)
    return text === "" || text === UNKNOWN_FUNCTION ? Option.none() : Option.some(text)
  })

const cleanLines = (lines: readonly string[]): readonly string[] =>
  lines.slice(0, MAX_CONTEXT_LINES).map((line) => clip(line, CONTEXT_LINE_LENGTH))

const contextFields = (frame: Frame) => ({
  ...Option.match(Option.fromUndefinedOr(frame.context_line), {
    onNone: () => ({}),
    onSome: (value) => ({ context_line: clip(value, CONTEXT_LINE_LENGTH) }),
  }),
  ...Option.match(Option.fromUndefinedOr(frame.pre_context), {
    onNone: () => ({}),
    onSome: (value) => ({ pre_context: cleanLines(value) }),
  }),
  ...Option.match(Option.fromUndefinedOr(frame.post_context), {
    onNone: () => ({}),
    onSome: (value) => ({ post_context: cleanLines(value) }),
  }),
})

const normalizeInApp = (
  path: Option.Option<string>,
  declared: Option.Option<boolean>,
): Option.Option<boolean> =>
  Option.match(path, {
    onNone: () => declared,
    onSome: (value) => (isVendor(value) ? Option.some(false) : declared),
  })

export const normalizeFrame = (frame: Frame, projectRoot: Option.Option<string>): Frame => {
  const filename = normalizePath(Option.fromUndefinedOr(frame.filename), projectRoot)
  const absPath = normalizePath(Option.fromUndefinedOr(frame.abs_path), projectRoot)
  const location = Option.orElse(filename, () => absPath)
  const functionName = cleanFunction(Option.fromUndefinedOr(frame.function))
  const lineno = Option.filter(Option.fromUndefinedOr(frame.lineno), (value) => value > 0)
  const colno = Option.filter(Option.fromUndefinedOr(frame.colno), (value) => value >= 0)
  const inApp = normalizeInApp(location, Option.fromUndefinedOr(frame.in_app))

  return {
    ...Option.match(filename, {
      onNone: () => ({}),
      onSome: (value) => ({ filename: value }),
    }),
    ...Option.match(absPath, {
      onNone: () => ({}),
      onSome: (value) => ({ abs_path: value }),
    }),
    ...Option.match(functionName, {
      onNone: () => ({}),
      onSome: (value) => ({ function: value }),
    }),
    ...Option.match(lineno, {
      onNone: () => ({}),
      onSome: (value) => ({ lineno: value }),
    }),
    ...Option.match(colno, {
      onNone: () => ({}),
      onSome: (value) => ({ colno: value }),
    }),
    ...Option.match(inApp, {
      onNone: () => ({}),
      onSome: (value) => ({ in_app: value }),
    }),
    ...contextFields(frame),
  }
}

export const hasLocation = (frame: Frame): boolean =>
  frame.filename !== undefined || frame.abs_path !== undefined
