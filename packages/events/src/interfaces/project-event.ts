import { ProjectIdSchema } from "@watchpost/projects/model"
import { Schema } from "effect"

import { EventSchema } from "./event.ts"
import { RawEventSchema } from "./payload.ts"

export const ProjectEventSchema = Schema.Struct({
  project_id: ProjectIdSchema,
  event: EventSchema,
  raw: RawEventSchema,
})

export type ProjectEvent = typeof ProjectEventSchema.Type
