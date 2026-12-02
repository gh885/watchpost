import type { Message } from "@watchpost/interfaces";
import { clean } from "../text.ts";
import { format } from "./format.ts";

const messageLimit = 8192;

const cleanText = (text: string | undefined): string | undefined => {
  if (text === undefined) return undefined;

  const cleaned = clean(text, messageLimit);
  return cleaned === "" ? undefined : cleaned;
};

export const normalizeMessage = (message: Message | undefined): Message | undefined => {
  if (message === undefined) return undefined;

  const rendered =
    message.formatted === undefined &&
    message.template !== undefined &&
    message.params !== undefined
      ? format(message.template, message.params)
      : undefined;
  const formatted = cleanText(message.formatted ?? rendered);
  const template = cleanText(message.template);
  const params =
    message.params === undefined || message.params.length === 0 ? undefined : message.params;

  return template === undefined && formatted === undefined
    ? undefined
    : { template, formatted, params };
};
