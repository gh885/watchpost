import { Schema } from "effect"
import { EventSchema } from "./event.ts"
import { RawEventSchema } from "./payload.ts"
import { ProjectIdSchema } from "@watchpost/projects/model"

export const ProjectEventSchema = Schema.Struct({
  project_id: ProjectIdSchema,
  event: EventSchema,
  raw: RawEventSchema,
})

export type ProjectEvent = typeof ProjectEventSchema.Type
