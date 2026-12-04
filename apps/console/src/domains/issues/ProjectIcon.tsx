export function ProjectIcon({ size = "default" }: { readonly size?: "default" | "sm" }) {
  return (
    <img
      src="/icons/vue.svg"
      className={size === "sm" ? "size-3 shrink-0" : "size-3.5 shrink-0"}
      width={size === "sm" ? 12 : 14}
      height={size === "sm" ? 12 : 14}
      alt=""
      aria-hidden="true"
    />
  )
}
