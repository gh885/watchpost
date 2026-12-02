import type { Exception } from "@watchpost/interfaces";
import { normalizeValue } from "../value.ts";
import { frameComponents } from "./frames.ts";

const unlabeled = "<unlabeled>";

export const exceptionComponents = (
  exception: Exception | undefined,
): ReadonlyArray<string> | undefined => {
  const value = exception?.values.at(-1);
  if (value === undefined) return undefined;

  const text = value.value === undefined ? undefined : normalizeValue(value.value);

  return [
    value.type ?? "<unknown>",
    text === undefined || text === "" ? unlabeled : text,
    ...frameComponents(value.stacktrace?.frames ?? []),
  ];
};
