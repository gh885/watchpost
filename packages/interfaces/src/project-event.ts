import { Schema } from "effect"
import { EventSchema } from "./event.ts"
import { ProjectIdSchema } from "./id.ts"

export const ProjectEventSchema = Schema.Struct({
  project_id: ProjectIdSchema,
  event: EventSchema,
})

export type ProjectEvent = typeof ProjectEventSchema.Type
