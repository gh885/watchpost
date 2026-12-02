import type { Frame } from "@watchpost/interfaces";

const maxFrames = 3;

const component = (frame: Frame): string | undefined => {
  const location = frame.filename ?? frame.abs_path;
  if (location === undefined) return undefined;

  const at = frame.lineno === undefined ? location : `${location}:${frame.lineno}`;
  return frame.function === undefined ? at : `${frame.function}@${at}`;
};

export const frameComponents = (frames: ReadonlyArray<Frame>): ReadonlyArray<string> => {
  const inApp = frames.filter((frame) => frame.in_app === true);
  const selected = (inApp.length === 0 ? frames : inApp).slice(-maxFrames);

  return selected.flatMap((frame) => component(frame) ?? []);
};
