import { SOURCE_FILE_TYPE_VALUES, type SourceFileType } from "@watchpost/artifacts"
import type { Frame } from "@watchpost/events/interfaces"
import type { Option } from "effect"

export { SOURCE_FILE_TYPE_VALUES as SOURCE_FILE_TYPES, type Frame, type SourceFileType }

export const SYMBOLICATION_ISSUE_VALUES = [
  "frame_without_debug_id",
  "bundle_missing",
  "sourcemap_missing",
  "sourcemap_invalid",
  "position_not_found",
  "source_missing",
] as const

export type SymbolicationIssueCode = (typeof SYMBOLICATION_ISSUE_VALUES)[number]

export type SymbolicationIssue = {
  readonly code: SymbolicationIssueCode
  readonly filename: Option.Option<string>
  readonly debugId: Option.Option<string>
}

export type DebugImage = {
  readonly codeFile: string
  readonly debugId: string
}

export type BundleEntry = {
  readonly path: string
  readonly url: string
  readonly type: SourceFileType
  readonly debugId: Option.Option<string>
}

export type BundleSource = {
  readonly entries: readonly BundleEntry[]
  readonly read: (path: string) => Option.Option<Uint8Array>
}

export type BundleLookup = (debugId: string) => Option.Option<BundleSource>

export type SourceContext = {
  readonly context_line: string
  readonly pre_context: readonly string[]
  readonly post_context: readonly string[]
}

export type SymbolicatedFrame = Frame &
  SourceContext & {
    readonly symbolicated: true
  }

export type SymbolicationResult = {
  readonly frames: readonly (Frame | SymbolicatedFrame)[]
  readonly issues: readonly SymbolicationIssue[]
}

export const isSymbolicated = (frame: Frame | SymbolicatedFrame): frame is SymbolicatedFrame =>
  "symbolicated" in frame && frame.symbolicated
