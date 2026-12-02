import type { Event, ExceptionValue, Frame } from "@watchpost/interfaces";
import type { Descriptor, EventTypeHandler, Location } from "./handler.ts";
import { formatTitle } from "./title.ts";

const unknownFunction = "?";

const toLocation = (frame: Frame): Location | undefined => {
  const filename = frame.filename ?? frame.abs_path;
  if (filename === undefined) return undefined;

  return {
    filename,
    function: frame.function === unknownFunction ? undefined : frame.function,
    lineno: frame.lineno,
  };
};

const locate = (value: ExceptionValue): Location | undefined => {
  const frames = value.stacktrace?.frames ?? [];
  const frame = frames.findLast((candidate) => candidate.in_app === true) ?? frames.at(-1);
  return frame === undefined ? undefined : toLocation(frame);
};

const describeException = (event: Event): Descriptor | undefined => {
  const value = event.exception?.values.at(-1);
  if (value === undefined) return undefined;

  const title = formatTitle([value.type, value.value]);
  return title === undefined ? undefined : { title, location: locate(value) };
};

const describeMessage = (event: Event): Descriptor | undefined => {
  const title = formatTitle([event.message?.formatted ?? event.message?.template]);
  return title === undefined ? undefined : { title };
};

export const errorHandler: EventTypeHandler = {
  describe: (event) => describeException(event) ?? describeMessage(event),
};
