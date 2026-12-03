import type { Event, EventType } from "@watchpost/interfaces"
import { errorHandler } from "./error.ts"
import { unlabeledDescriptor } from "./generic.ts"
import type { Descriptor, EventTypeHandler } from "./handler.ts"

const HANDLERS: Record<EventType, EventTypeHandler> = {
  error: errorHandler,
  transaction: { describe: unlabeledDescriptor },
  generic: { describe: unlabeledDescriptor },
}

export const describe = (event: Event): Descriptor =>
  HANDLERS[event.type].describe(event) ?? unlabeledDescriptor(event)
