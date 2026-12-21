export type ProbeRequest = {
  readonly url: string
  readonly status: number
  readonly rateLimits: string | null
  readonly retryAfter: string | null
}

export type ProbeResult = {
  readonly eventId: string
  readonly requests: readonly ProbeRequest[]
}

export type TargetConfig = {
  readonly dsn: string
  readonly release: string
  readonly environment: string
  readonly failureDetail?: string
}

export type TargetApi = {
  readonly init: (config: TargetConfig) => void
  readonly waitLastCrashEventId: () => Promise<string>
  readonly captureWithFetchProbe: (message: string) => Promise<ProbeResult>
}

declare global {
  interface Window {
    readonly watchpostTarget?: TargetApi
  }
}
