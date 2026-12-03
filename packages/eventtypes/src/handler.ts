import type { Event, Location } from "@watchpost/interfaces"

export type Descriptor = {
  readonly title: string
  readonly location?: Location
}

export type EventTypeHandler = {
  readonly describe: (event: Event) => Descriptor | undefined
}
