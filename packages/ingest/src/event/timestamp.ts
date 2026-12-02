const maxFutureSeconds = 60;

export const clampTimestamp = (timestamp: number, now: number): number =>
  timestamp > now + maxFutureSeconds ? now : timestamp;
