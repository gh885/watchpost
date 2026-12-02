import type { Frame } from "@watchpost/interfaces";
import { hasLocation, normalizeFrame } from "./frame.ts";

const maxFrames = 100;

export const normalizeFrames = (
  frames: ReadonlyArray<Frame>,
  projectRoot: string | undefined,
): ReadonlyArray<Frame> =>
  frames
    .slice(-maxFrames)
    .map((frame) => normalizeFrame(frame, projectRoot))
    .filter(hasLocation);
