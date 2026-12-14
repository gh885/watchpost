import type { Frame } from "@watchpost/events/interfaces"
import type { Option } from "effect"

import { hasLocation, normalizeFrame } from "./frame.ts"

const MAX_FRAMES = 100

export const normalizeFrames = (
  frames: readonly Frame[],
  projectRoot: Option.Option<string>,
): readonly Frame[] =>
  frames
    .slice(-MAX_FRAMES)
    .map((frame) => normalizeFrame(frame, projectRoot))
    .filter(hasLocation)
