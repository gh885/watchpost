export type FuzzFailureKind = "exception" | "timeout" | "hard-timeout" | "memory"

export type FuzzTarget = {
  readonly name: string
  readonly description: string
  readonly scopePrefixes: readonly string[]
  readonly seeds: () => readonly Uint8Array[]
  readonly dictionary: readonly Uint8Array[]
  readonly timeoutMs: number
  readonly maxInputBytes: number
  readonly maxMemoryDeltaBytes?: number
  readonly run: (input: Uint8Array) => void | Promise<void>
}

export type FuzzFailureDetails = {
  readonly kind: FuzzFailureKind
  readonly message: string
  readonly stack?: string
  readonly elapsedMs: number
  readonly memoryDeltaBytes?: number
}

export type FuzzFailure = FuzzFailureDetails & {
  readonly originalInput: Uint8Array
  readonly minimizedInput: Uint8Array
  readonly iteration: number
}

export type FuzzRunConfig = Partial<Pick<FuzzTarget, "timeoutMs" | "maxInputBytes">> & {
  readonly targetName: string
  readonly durationSeconds: number
  readonly maxRuns: number
  readonly seed: number
  readonly hardTimeoutMs?: number
  readonly corpusDir?: string
  readonly artifactsDir: string
  readonly reproFile?: string
}

export type FuzzArtifactRecord = Pick<FuzzFailure, "kind" | "iteration" | "elapsedMs" | "message"> &
  Pick<FuzzRunConfig, "seed"> & {
    readonly target: string
    readonly originalFile: string
    readonly minimizedFile: string
    readonly reportFile: string
    readonly originalBytes: number
    readonly minimizedBytes: number
  }

export type FuzzSummary = {
  readonly target: string
  readonly seed: number
  readonly executions: number
  readonly corpusSize: number
  readonly edgesCovered: number
  readonly elapsedMs: number
  readonly maxInputElapsedMs: number
  readonly failure?: FuzzFailure
  readonly artifact?: FuzzArtifactRecord
}
