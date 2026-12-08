const MAX_FUTURE_SECONDS = 60

export const clampTimestamp = (timestamp: number, now: number): number =>
  timestamp > now + MAX_FUTURE_SECONDS ? now : timestamp
