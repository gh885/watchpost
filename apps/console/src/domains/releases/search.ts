import { Schema } from "effect"

import {
  NonEmptyStringSchema,
  ProjectIdParamSchema,
  createSearchParser,
} from "#/shared/router/search.ts"

const ReleasesSearchSchema = Schema.Struct({
  projectId: Schema.optionalKey(ProjectIdParamSchema),
  query: Schema.optionalKey(NonEmptyStringSchema),
})

export const parseReleasesSearch = createSearchParser(ReleasesSearchSchema)

const ReleaseDetailTabSchema = Schema.Literals(["overview", "commits", "files"])

const ReleaseDetailSearchSchema = Schema.Struct({
  tab: Schema.optionalKey(ReleaseDetailTabSchema),
})

export type ReleaseDetailTab = typeof ReleaseDetailTabSchema.Type
export const parseReleaseDetailSearch = createSearchParser(ReleaseDetailSearchSchema)
