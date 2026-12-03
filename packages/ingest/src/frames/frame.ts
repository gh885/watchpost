import type { Frame } from "@watchpost/interfaces"
import { sanitize } from "../text.ts"
import { normalizePath } from "./path.ts"

const UNKNOWN_FUNCTION = "?"
const VENDOR_MARKERS = ["node_modules/", "node:", "<anonymous>"]

const isVendor = (path: string): boolean =>
  VENDOR_MARKERS.some((marker) => path.startsWith(marker) || path.includes(marker))

const cleanFunction = (name: string | undefined): string | undefined => {
  if (name === undefined) return undefined

  const text = sanitize(name)
  return text === "" || text === UNKNOWN_FUNCTION ? undefined : text
}

const normalizeInApp = (
  path: string | undefined,
  declared: boolean | undefined,
): boolean | undefined => {
  if (path === undefined) return declared

  return isVendor(path) ? false : declared
}

export const normalizeFrame = (frame: Frame, projectRoot: string | undefined): Frame => {
  const filename = normalizePath(frame.filename, projectRoot)
  const absPath = normalizePath(frame.abs_path, projectRoot)
  const location = filename ?? absPath

  return {
    filename,
    abs_path: absPath,
    function: cleanFunction(frame.function),
    lineno: frame.lineno !== undefined && frame.lineno > 0 ? frame.lineno : undefined,
    colno: frame.colno !== undefined && frame.colno >= 0 ? frame.colno : undefined,
    in_app: normalizeInApp(location, frame.in_app),
  }
}

export const hasLocation = (frame: Frame): boolean =>
  frame.filename !== undefined || frame.abs_path !== undefined
