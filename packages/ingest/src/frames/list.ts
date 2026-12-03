import type { Frame } from "@watchpost/interfaces"
import { hasLocation, normalizeFrame } from "./frame.ts"

const MAX_FRAMES = 100

export const normalizeFrames = (
  frames: ReadonlyArray<Frame>,
  projectRoot: string | undefined,
): ReadonlyArray<Frame> =>
  frames
    .slice(-MAX_FRAMES)
    .map((frame) => normalizeFrame(frame, projectRoot))
    .filter(hasLocation)
