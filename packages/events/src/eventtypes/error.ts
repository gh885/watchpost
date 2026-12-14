import type { Event, ExceptionValue, Frame, Location } from "@watchpost/events/interfaces"
import { Option } from "effect"

import type { Descriptor, EventTypeHandler } from "./handler.ts"
import { formatTitle } from "./title.ts"

const toLocation = (frame: Frame): Option.Option<Location> => {
  const filename = Option.orElse(Option.fromUndefinedOr(frame.filename), () =>
    Option.fromUndefinedOr(frame.abs_path),
  )
  return Option.map(filename, (name) => ({
    filename: name,
    ...Option.match(Option.fromUndefinedOr(frame.function), {
      onNone: () => ({}),
      onSome: (fn) => ({ function: fn }),
    }),
    ...Option.match(Option.fromUndefinedOr(frame.lineno), {
      onNone: () => ({}),
      onSome: (lineno) => ({ lineno }),
    }),
  }))
}

const locate = (value: ExceptionValue): Option.Option<Location> => {
  const frames = Option.getOrElse(
    Option.map(Option.fromUndefinedOr(value.stacktrace), (trace) => trace.frames),
    () => [],
  )
  const frame = frames.findLast((candidate) => candidate.in_app === true) ?? frames.at(-1)
  return Option.flatMap(Option.fromUndefinedOr(frame), (entry) => toLocation(entry))
}

const describeException = (event: Event): Option.Option<Descriptor> => {
  const value = Option.flatMap(Option.fromUndefinedOr(event.exception), (exception) =>
    Option.fromUndefinedOr(exception.values.at(-1)),
  )
  return Option.flatMap(value, (entry) =>
    Option.map(
      formatTitle([Option.fromUndefinedOr(entry.type), Option.fromUndefinedOr(entry.value)]),
      (title) => ({ title, location: locate(entry) }),
    ),
  )
}

const describeMessage = (event: Event): Option.Option<Descriptor> =>
  Option.map(
    formatTitle([Option.fromUndefinedOr(event.message?.formatted ?? event.message?.template)]),
    (title) => ({ title, location: Option.none() }),
  )

export const errorHandler: EventTypeHandler = {
  describe: (event) => Option.orElse(describeException(event), () => describeMessage(event)),
}
