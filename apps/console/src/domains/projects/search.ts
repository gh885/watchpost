import { Schema } from "effect"

import {
  NonEmptyStringSchema,
  ProjectIdParamSchema,
  createSearchParser,
} from "#/shared/router/search.ts"

const ProjectSearchSchema = Schema.Struct({
  projectId: Schema.optionalKey(ProjectIdParamSchema),
})

const SourceMapsSearchSchema = Schema.Struct({
  query: Schema.optionalKey(NonEmptyStringSchema),
})

export const parseProjectSearch = createSearchParser(ProjectSearchSchema)
export const parseSourceMapsSearch = createSearchParser(SourceMapsSearchSchema)
