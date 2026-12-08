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
  readonly size?: "default" | "sm" | undefined
}) {
  const name = platform === "node" ? "nodejs" : platform
  const src =
    name !== undefined && PLATFORM_ICONS.has(name) ? `/icons/${name}.svg` : "/icons/default.svg"
  return (
    <img
      src={src}
      className={size === "sm" ? "size-3 shrink-0" : "size-3.5 shrink-0"}
      width={size === "sm" ? 12 : 14}
      height={size === "sm" ? 12 : 14}
      alt=""
      aria-hidden="true"
    />
  )
}
