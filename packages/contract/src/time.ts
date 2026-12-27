export const epochSecondsToDate = (seconds: number): Date => new Date(seconds * 1000)

export const dateToEpochSeconds = (date: Date): number => date.getTime() / 1000

export const epochSecondsNow = (): number => Math.floor(Date.now() / 1000)
