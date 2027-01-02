import { Schema } from "effect"

import {
  NonEmptyStringSchema,
  ProjectIdParamSchema,
  createSearchParser,
  searchParamWithDefault,
} from "#/shared/router/search.ts"

const ReleasesSearchSchema = Schema.Struct({
  projectId: Schema.optionalKey(ProjectIdParamSchema),
  query: Schema.optionalKey(NonEmptyStringSchema),
})

export const parseReleasesSearch = createSearchParser(ReleasesSearchSchema)

const ReleaseDetailTabSchema = Schema.Literals(["overview", "commits", "files"])

export type ReleaseDetailTab = typeof ReleaseDetailTabSchema.Type

export const RELEASE_DETAIL_SEARCH_DEFAULTS = { tab: "overview" } as const

const ReleaseDetailSearchSchema = Schema.Struct({
  tab: searchParamWithDefault(ReleaseDetailTabSchema, RELEASE_DETAIL_SEARCH_DEFAULTS.tab),
})

export const parseReleaseDetailSearch = createSearchParser(ReleaseDetailSearchSchema)
