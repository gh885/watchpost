import type { Event } from "@watchpost/interfaces";
import { exceptionComponents } from "./components/exception.ts";
import { messageComponents } from "./components/message.ts";

const unlabeled = ["<unlabeled>"];

const components = (event: Event): ReadonlyArray<string> => {
  if (event.fingerprint !== undefined && event.fingerprint.length > 0) return event.fingerprint;

  return exceptionComponents(event.exception) ?? messageComponents(event.message) ?? unlabeled;
};

export const fingerprint = (event: Event): string => JSON.stringify(components(event));
