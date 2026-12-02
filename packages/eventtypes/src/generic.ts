import type { Event } from "@watchpost/interfaces";
import type { Descriptor } from "./handler.ts";

export const unlabeledDescriptor = (event: Event): Descriptor => ({ title: `${event.type} 事件` });
