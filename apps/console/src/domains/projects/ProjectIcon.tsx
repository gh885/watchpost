import { cn } from "cn"

import { PLATFORMS } from "./platforms.ts"

const PLATFORM_ICONS: ReadonlySet<string> = new Set([
  ...PLATFORMS.map((platform) => platform.id),
  "default",
])

const ICON_SIZES = {
  sm: { dimensions: 12, className: "size-3" },
  default: { dimensions: 14, className: "size-3.5" },
  lg: { dimensions: 18, className: "size-6" },
}

export function ProjectIcon({
  platform,
  size = "default",
}: {
  readonly platform: string | undefined
  readonly size?: keyof typeof ICON_SIZES
}) {
  const name = platform === "node" ? "nodejs" : platform
  const { dimensions, className } = ICON_SIZES[size]
  const src =
    name !== undefined && PLATFORM_ICONS.has(name) ? `/icons/${name}.svg` : "/icons/default.svg"
  return (
    <img
      src={src}
      className={cn("shrink-0", className)}
      width={dimensions}
      height={dimensions}
      alt=""
      aria-hidden="true"
    />
  )
}
