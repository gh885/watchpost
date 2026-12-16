export type VolumeSnapshot = {
  readonly events: string
  readonly users: string
  readonly ticks: readonly number[]
  readonly labels: readonly string[]
  readonly bars: readonly {
    readonly bucket: number
    readonly bars: readonly { readonly percent: number; readonly tone: "error" | "neutral" }[]
  }[]
  readonly buckets: number
}

export const demoDetailSections: { readonly volume: VolumeSnapshot } = {
  volume: {
    events: "6",
    users: "6",
    ticks: [2, 1, 0],
    labels: ["Dec 2 16:00", "Dec 4 16:00", "Dec 6 16:00", "Dec 8 16:00"],
    buckets: 44,
    bars: [
      {
        bucket: 5,
        bars: [
          { percent: 34, tone: "neutral" },
          { percent: 34, tone: "neutral" },
        ],
      },
      {
        bucket: 13,
        bars: [
          { percent: 58, tone: "neutral" },
          { percent: 62, tone: "error" },
        ],
      },
      {
        bucket: 19,
        bars: [
          { percent: 76, tone: "neutral" },
          { percent: 76, tone: "neutral" },
          { percent: 82, tone: "error" },
        ],
      },
      {
        bucket: 31,
        bars: [
          { percent: 44, tone: "neutral" },
          { percent: 48, tone: "error" },
        ],
      },
    ],
  },
}
