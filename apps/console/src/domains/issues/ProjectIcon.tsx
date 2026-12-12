import { cn } from "cn"

const PLATFORM_ICONS = new Set([
  "javascript",
  "python",
  "go",
  "java",
  "php",
  "ruby",
  "dotnet",
  "nodejs",
  "react",
  "vue",
  "default",
])

export function ProjectIcon({
  platform,
  size = "default",
}: {
  readonly platform?: string | undefined
  readonly size?: "default" | "sm" | "lg" | undefined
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
