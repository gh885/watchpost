import type { ProjectEvent } from "@watchpost/interfaces";
import {
  normalizeContexts,
  normalizeEnvironment,
  normalizePlatform,
  normalizeRelease,
} from "./event/fields.ts";
import { clampTimestamp } from "./event/timestamp.ts";
import { normalizeException } from "./exception/value.ts";
import { normalizeMessage } from "./message/sanitize.ts";

export type NormalizeOptions = {
  readonly now: number;
  readonly projectRoot?: string | undefined;
};

export const normalize = (event: ProjectEvent, options: NormalizeOptions): ProjectEvent => {
  const projectRoot = options.projectRoot;

  return {
    project_id: event.project_id,
    event: {
      ...event.event,
      timestamp: clampTimestamp(event.event.timestamp, options.now),
      environment: normalizeEnvironment(event.event.environment),
      release: normalizeRelease(event.event.release),
      platform: normalizePlatform(event.event.platform),
      message: normalizeMessage(event.event.message),
      exception: normalizeException(event.event.exception, projectRoot),
      contexts: normalizeContexts(event.event.contexts),
    },
  };
};
