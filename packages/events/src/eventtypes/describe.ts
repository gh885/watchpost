import type { Event, EventType, Frame, Location } from "@watchpost/events/interfaces"
import { Option } from "effect"

export type Descriptor = {
  readonly title: string
  readonly location: Option.Option<Location>
}

export type EventTypeHandler = {
  readonly describe: (event: Event) => Option.Option<Descriptor>
}

const MAX_TITLE_LENGTH = 200

const formatTitle = (parts: readonly (string | undefined)[]): Option.Option<string> => {
  const text = parts
    .filter((part): part is string => part !== undefined && part !== "")
    .join(": ")
    .replaceAll(/\s+/gu, " ")
    .trim()
  if (text === "") return Option.none()
  return Option.some(text.length > MAX_TITLE_LENGTH ? `${text.slice(0, MAX_TITLE_LENGTH)}…` : text)
}

const toLocation = (frame: Frame): Option.Option<Location> => {
  const filename = frame.filename ?? frame.abs_path
  if (filename === undefined) return Option.none()
  return Option.some({
    filename,
    ...(frame.function !== undefined ? { function: frame.function } : {}),
    ...(frame.lineno !== undefined ? { lineno: frame.lineno } : {}),
  })
}

const describeException = (event: Event): Option.Option<Descriptor> => {
  const entry = event.exception?.values.at(-1)
  if (entry === undefined) return Option.none()
  const frames = entry.stacktrace?.frames ?? []
  const frame = frames.findLast((candidate) => candidate.in_app === true) ?? frames.at(-1)
  return Option.map(formatTitle([entry.type, entry.value]), (title) => ({
    title,
    location: frame === undefined ? Option.none() : toLocation(frame),
  }))
}

const describeMessage = (event: Event): Option.Option<Descriptor> =>
  Option.map(formatTitle([event.message?.formatted ?? event.message?.template]), (title) => ({
    title,
    location: Option.none(),
  }))

const unlabeled = (event: Event): Descriptor => ({
  title: `${event.type} 事件`,
  location: Option.none(),
})

const HANDLERS: Record<EventType, EventTypeHandler> = {
  error: {
    describe: (event) => Option.orElse(describeException(event), () => describeMessage(event)),
  },
  transaction: {
    describe: (event) =>
      Option.map(formatTitle([event.transaction]), (title) => ({
        title,
        location: Option.none(),
      })),
  },
  generic: { describe: (event) => Option.some(unlabeled(event)) },
}

export const describe = (event: Event): Descriptor =>
  Option.getOrElse(HANDLERS[event.type].describe(event), () => unlabeled(event))
