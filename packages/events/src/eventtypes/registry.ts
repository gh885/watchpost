import type { Event, EventType } from "@watchpost/events/interfaces"
import { Option } from "effect"

import { errorHandler } from "./error.ts"
import { unlabeledDescriptor } from "./generic.ts"
import type { Descriptor, EventTypeHandler } from "./handler.ts"

const HANDLERS: Record<EventType, EventTypeHandler> = {
  error: errorHandler,
  transaction: { describe: (event) => Option.some(unlabeledDescriptor(event)) },
  generic: { describe: (event) => Option.some(unlabeledDescriptor(event)) },
}

export const describe = (event: Event): Descriptor =>
  Option.getOrElse(HANDLERS[event.type].describe(event), () => unlabeledDescriptor(event))
