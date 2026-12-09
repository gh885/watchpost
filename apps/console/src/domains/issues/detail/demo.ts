export type TagStat = {
  readonly key: string
  readonly percent: number
  readonly value: string
}

type VolumeBar = {
  readonly percent: number
  readonly tone: "error" | "neutral"
}

type VolumeBucket = {
  readonly bucket: number
  readonly bars: readonly VolumeBar[]
}

export type VolumeSnapshot = {
  readonly events: string
  readonly users: string
  readonly ticks: readonly number[]
  readonly labels: readonly string[]
  readonly bars: readonly VolumeBucket[]
  readonly buckets: number
}

type Crumb = {
  readonly time: string
  readonly category: string
  readonly message: string
}

export type EventExtras = {
  readonly crumbs: readonly Crumb[]
  readonly traceId: string
  readonly spanId: string
  readonly tags: readonly TagStat[]
}

type DetailSections = {
  readonly volume: VolumeSnapshot
  readonly tags: readonly TagStat[]
  readonly extras: EventExtras
}

export const demoDetailSections: DetailSections = {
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
  tags: [
    { key: "browser", percent: 100, value: "Chrome 141" },
    { key: "release", percent: 100, value: "2.14.0" },
    { key: "url", percent: 100, value: "...le.com/checkout" },
    { key: "environment", percent: 67, value: "staging" },
  ],
  extras: {
    crumbs: [
      { time: "16:00:01", category: "navigation", message: "checkout" },
      { time: "16:00:02", category: "http", message: "cart" },
      { time: "16:00:03", category: "console", message: "cache" },
      { time: "16:00:04", category: "ui.click", message: "pay" },
      { time: "16:00:05", category: "http", message: "orders" },
      { time: "16:00:06", category: "console", message: "retry" },
      { time: "16:00:07", category: "http", message: "orders" },
      { time: "16:00:08", category: "console", message: "retry" },
      { time: "16:00:09", category: "http", message: "gateway" },
      { time: "16:00:10", category: "ui.click", message: "support" },
      { time: "16:00:11", category: "navigation", message: "supportPage" },
      { time: "16:00:12", category: "console", message: "unhandled" },
    ],
    traceId: "bc0115bbb8a9f48e71a2b8f228a2ee29",
    spanId: "9b7c5a3d21f0e4c8",
    tags: [
      { key: "browser", percent: 100, value: "Chrome 141" },
      { key: "browser.name", percent: 100, value: "Chrome" },
      { key: "environment", percent: 67, value: "staging" },
      { key: "operatingSystem", percent: 100, value: "Windows 11" },
      { key: "release", percent: 100, value: "2.14.0" },
      { key: "runtime", percent: 100, value: "v22" },
      { key: "server_name", percent: 67, value: "web-7" },
      { key: "transaction", percent: 100, value: "POST /api/orders" },
      { key: "url", percent: 100, value: "https://shop.example.com/checkout" },
      { key: "user", percent: 100, value: "id:u_8842" },
    ],
  },
}
