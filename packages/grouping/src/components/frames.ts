import type { Frame } from "@watchpost/interfaces"

export const frameComponents = (frames: ReadonlyArray<Frame>): ReadonlyArray<string> => {
  const inApp = frames.filter((frame) => frame.in_app === true)
  const selected = (inApp.length === 0 ? frames : inApp).slice(-3)
  return selected.map((frame) =>
    JSON.stringify([frame.filename ?? frame.abs_path, frame.function ?? null]),
  )
}
