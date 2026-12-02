import { Schema } from "effect";
import { EventSchema } from "./event.ts";

export const ProjectEventSchema = Schema.Struct({
  project_id: Schema.String,
  event: EventSchema,
});

export type ProjectEvent = typeof ProjectEventSchema.Type;
