import type { Event, Location } from "@watchpost/events/interfaces"
import type { Option } from "effect"

export type Descriptor = {
  readonly title: string
  readonly location: Option.Option<Location>
}

export type EventTypeHandler = {
  readonly describe: (event: Event) => Option.Option<Descriptor>
}
