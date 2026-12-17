import { CROSS_STARS, DOT_STARS } from "#/auth/stars.ts"

const ARTWORK_WIDTH = 2800
const ARTWORK_HEIGHT = 2000
const PLAYBACK_RATE = 2

type ArtworkLayer = {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly frames: number
  readonly playback: "static" | "idle" | "hover" | "reaction"
  readonly fps: number
  readonly delay: number
  readonly drift?: { readonly x?: number; readonly y?: number }
  readonly entrance?: { readonly x?: number; readonly y?: number }
}

const ARTWORK_LAYERS: readonly ArtworkLayer[] = [
  {
    id: "clouds",
    x: 377.78,
    y: 42.82,
    width: 1364.22,
    height: 561.27,
    frames: 1,
    playback: "static",
    fps: 4,
    delay: 1,
  },
  {
    id: "ufo-crash",
    x: 159.69,
    y: 816.62,
    width: 628.58,
    height: 838.46,
    frames: 1,
    playback: "static",
    fps: 4,
    delay: 0.6,
    entrance: { y: -132 },
  },
  {
    id: "platform-01",
    x: 1595.28,
    y: 47.02,
    width: 1028.28,
    height: 1860.28,
    frames: 1,
    playback: "static",
    fps: 4,
    delay: 0,
    entrance: { y: -159 },
  },
  {
    id: "platform-02",
    x: 1026.32,
    y: 310.07,
    width: 1323.22,
    height: 1801.49,
    frames: 1,
    playback: "static",
    fps: 4,
    delay: 0.3,
    entrance: { y: 249 },
  },
  {
    id: "characters",
    x: 1051.15,
    y: 54.48,
    width: 1475.52,
    height: 1945.1,
    frames: 1,
    playback: "static",
    fps: 4,
    delay: 1.8,
  },
  {
    id: "details",
    x: 1090.37,
    y: 51.83,
    width: 1340.37,
    height: 1885.21,
    frames: 1,
    playback: "static",
    fps: 4,
    delay: 2.5,
  },
  {
    id: "error",
    x: 2431.54,
    y: 584.79,
    width: 146.81,
    height: 212.53,
    frames: 1,
    playback: "static",
    fps: 4,
    delay: 1.8,
  },
  {
    id: "cat",
    x: 1268.98,
    y: 635.1,
    width: 179.4,
    height: 505.09,
    frames: 2,
    playback: "reaction",
    fps: 4,
    delay: 0.9,
  },
  {
    id: "running-error",
    x: 1341.62,
    y: 331.45,
    width: 181,
    height: 165,
    frames: 8,
    playback: "hover",
    fps: 10,
    delay: 0.97,
  },
  {
    id: "wizard",
    x: 1393,
    y: 104.83,
    width: 493.96,
    height: 329.66,
    frames: 2,
    playback: "hover",
    fps: 4,
    delay: 3,
  },
  {
    id: "ufo",
    x: 2361.31,
    y: 112.78,
    width: 231.08,
    height: 371,
    frames: 2,
    playback: "hover",
    fps: 4,
    delay: 3,
  },
  {
    id: "seer",
    x: 1801.63,
    y: 529.89,
    width: 126.67,
    height: 183.38,
    frames: 2,
    playback: "hover",
    fps: 4,
    delay: 3,
  },
  {
    id: "little-bug",
    x: 1362.26,
    y: 1330.72,
    width: 218.89,
    height: 195.04,
    frames: 2,
    playback: "hover",
    fps: 4,
    delay: 3,
  },
  {
    id: "thumbs-up",
    x: 2042.78,
    y: 1427.18,
    width: 136.21,
    height: 291.5,
    frames: 2,
    playback: "hover",
    fps: 4,
    delay: 3,
  },
  {
    id: "trash-fire",
    x: 958,
    y: 994.7,
    width: 235.85,
    height: 294.68,
    frames: 2,
    playback: "idle",
    fps: 4,
    delay: 2.6,
    drift: { x: -32 },
  },
  {
    id: "sentry",
    x: 2086.77,
    y: 652.32,
    width: 362.52,
    height: 409.69,
    frames: 2,
    playback: "idle",
    fps: 4,
    delay: 2,
    drift: { y: -21 },
  },
  {
    id: "bird",
    x: 2213.97,
    y: 1017.49,
    width: 510.92,
    height: 347.68,
    frames: 2,
    playback: "idle",
    fps: 4,
    delay: 4,
    drift: { x: 37, y: -29 },
    entrance: { x: 400, y: -357 },
  },
]

const percent = (value: number, total: number) => `${(value / total) * 100}%`

const offset = (value: number | undefined, total: number) =>
  value === undefined ? "0%" : `${(value / total) * 100}%`

export function BrandBackground() {
  return (
    <svg
      className="pointer-events-none absolute inset-0 size-full overflow-hidden"
      viewBox="0 0 2048 1152"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
    >
      <image href="/brand/nebula.svg" width="2048" height="1152" />
      <g className="text-on-vibrant-light" fill="currentColor">
        {DOT_STARS.map(([x, y, radius, opacity], index) => (
          <circle
            key={`${x}-${y}`}
            className="auth-page-star"
            cx={x}
            cy={y}
            r={radius}
            fillOpacity={opacity}
            style={{
              animationDelay: `${(-index * 0.37) / PLAYBACK_RATE}s`,
              animationDuration: `${(4 + (index % 7) * 0.4) / PLAYBACK_RATE}s`,
            }}
          />
        ))}
        {CROSS_STARS.map((path, index) => (
          <path
            key={path}
            className="auth-page-star"
            d={path}
            style={{
              animationDelay: `${(-index * 0.83) / PLAYBACK_RATE}s`,
              animationDuration: `${(5 + (index % 3)) / PLAYBACK_RATE}s`,
            }}
          />
        ))}
      </g>
    </svg>
  )
}

export function BrandArtwork() {
  return (
    <div className="auth-page-art-canvas absolute top-0 right-0 h-full">
      {ARTWORK_LAYERS.map((layer) => (
        <div
          key={layer.id}
          className="auth-page-art-layer absolute"
          data-layer={layer.id}
          data-playback={layer.playback}
          data-frames={layer.frames}
          style={{
            left: percent(layer.x, ARTWORK_WIDTH),
            top: percent(layer.y, ARTWORK_HEIGHT),
            width: percent(layer.width, ARTWORK_WIDTH),
            height: percent(layer.height, ARTWORK_HEIGHT),
            ["--enter-x" as string]: offset(layer.entrance?.x, layer.width),
            ["--enter-y" as string]: offset(layer.entrance?.y, layer.height),
            ["--enter-delay" as string]: `${layer.delay / PLAYBACK_RATE}s`,
            ["--drift-x" as string]: offset(layer.drift?.x, layer.width),
            ["--drift-y" as string]: offset(layer.drift?.y, layer.height),
            ["--frames" as string]: layer.frames,
            ["--last-frame" as string]:
              layer.frames > 1 ? `${(layer.frames / (layer.frames - 1)) * 100}%` : "0%",
            ["--sprite-duration" as string]: `${layer.frames / (layer.fps * PLAYBACK_RATE)}s`,
          }}
        >
          <div className="auth-page-art-drift absolute inset-0">
            <img
              className="auth-page-art-sprite block size-full object-cover select-none"
              src={`/brand/${layer.id}.avif`}
              alt=""
              width={Math.round(layer.width)}
              height={Math.round(layer.height)}
              draggable={false}
              decoding="async"
              fetchPriority={layer.delay > 0.6 || layer.playback !== "static" ? "low" : undefined}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

export function BrandCritter() {
  return (
    <img
      className="auth-page-critter pointer-events-none absolute right-0 hidden object-cover md:block"
      src="/brand/critter.avif"
      alt=""
      width={400}
      height={503}
      decoding="async"
      fetchPriority="low"
      aria-hidden="true"
    />
  )
}
