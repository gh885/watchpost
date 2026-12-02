import type { Exception, ExceptionValue } from "@watchpost/interfaces";
import { clean } from "../text.ts";
import { normalizeFrames } from "../frames/list.ts";

const maxValues = 10;
const valueLimit = 8192;

const normalizeValue = (value: ExceptionValue, projectRoot: string | undefined): ExceptionValue => {
  const text = value.value === undefined ? undefined : clean(value.value, valueLimit);
  const frames =
    value.stacktrace === undefined ? [] : normalizeFrames(value.stacktrace.frames, projectRoot);

  return {
    type: value.type,
    value: text === "" ? undefined : text,
    stacktrace: frames.length === 0 ? undefined : { frames },
  };
};

export const normalizeException = (
  exception: Exception | undefined,
  projectRoot: string | undefined,
): Exception | undefined => {
  if (exception === undefined) return undefined;

  const values = exception.values
    .slice(-maxValues)
    .map((value) => normalizeValue(value, projectRoot));

  return values.length === 0 ? undefined : { values };
};
