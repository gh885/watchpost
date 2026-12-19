import { cn } from "cn"

import { PLATFORMS } from "./platforms.ts"

const PLATFORM_ICONS: ReadonlySet<string> = new Set([
  ...PLATFORMS.map((platform) => platform.id),
  "default",
])

export function ProjectIcon({
  platform,
  size = "default",
}: {
  readonly platform: string | undefined
  readonly size?: "default" | "sm" | "lg"
}) {
  const name = platform === "node" ? "nodejs" : platform
  const dimensions = size === "lg" ? 18 : size === "sm" ? 12 : 14
  const src =
    name !== undefined && PLATFORM_ICONS.has(name) ? `/icons/${name}.svg` : "/icons/default.svg"
  return (
    <img
      src={src}
      className={cn("shrink-0", size === "lg" ? "size-6" : size === "sm" ? "size-3" : "size-3.5")}
      width={dimensions}
      height={dimensions}
      alt=""
      aria-hidden="true"
    />
  )
}
