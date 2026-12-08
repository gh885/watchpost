import { Schema } from "effect"
import { EventSchema } from "./event.ts"
import { ProjectIdSchema } from "@watchpost/projects/model"

export const ProjectEventSchema = Schema.Struct({
  project_id: ProjectIdSchema,
  event: EventSchema,
})

export type ProjectEvent = typeof ProjectEventSchema.Type
