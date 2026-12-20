import type { Option } from "effect"

export type Frame = {
  readonly filename?: string
  readonly abs_path?: string
  readonly function?: string
  readonly raw_function?: string
  readonly module?: string
  readonly package?: string
  readonly platform?: string
  readonly lineno?: number
  readonly colno?: number
  readonly in_app?: boolean
  readonly symbolicated?: boolean
  readonly vars?: Readonly<Record<string, unknown>>
  readonly context_line?: string
  readonly pre_context?: readonly string[]
  readonly post_context?: readonly string[]
}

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

export const SOURCE_FILE_TYPES = [
  "minified_source",
  "minified_source_indexed",
  "source_map",
  "source",
  "indexed_ram_bundle",
] as const

export type SourceFileType = (typeof SOURCE_FILE_TYPES)[number]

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
