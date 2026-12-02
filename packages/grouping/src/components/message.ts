import type { Message } from "@watchpost/interfaces";
import { normalizeValue } from "../value.ts";

export const messageComponents = (
  message: Message | undefined,
): ReadonlyArray<string> | undefined => {
  const text = message?.template ?? message?.formatted;
  if (text === undefined) return undefined;

  const normalized = normalizeValue(text);
  return normalized === "" ? undefined : [normalized];
};
