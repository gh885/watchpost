import type { Event } from "@watchpost/events/interfaces"
import { Option } from "effect"

import type { Descriptor } from "./handler.ts"

export const unlabeledDescriptor = (event: Event): Descriptor => ({
  title: `${event.type} 事件`,
  location: Option.none(),
})
