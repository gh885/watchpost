import {
  EventIdSchema,
  IssueRangeSchema,
  IssueSortSchema,
  IssueTagSortSchema,
  IssueTrendRangeSchema,
  IssueViewStatusSchema,
  type IssueRange,
  type IssueSort,
  type IssueTagSort,
  type IssueTrendRange,
  type IssueViewStatus,
  type SavedIssueView,
} from "@watchpost/contract"
import { Option, Schema } from "effect"

import { parseProjectId } from "#/domains/projects/search.ts"

import type { IssueListFilters } from "./queries.ts"

const ISSUE_FEED_VIEWS = [
  "feed",
  "errors",
  "metrics",
  "warnings",
  "feedback",
  "autofix",
  "recent",
  "views",
] as const

export type IssueFeedView = (typeof ISSUE_FEED_VIEWS)[number]

export type IssuesSearch = {
  readonly projectId?: string
  readonly status?: IssueViewStatus
  readonly view?: IssueFeedView
  readonly query?: string
  readonly range?: IssueRange
  readonly sort?: IssueSort
  readonly trend?: IssueTrendRange
  readonly environment?: string
  readonly release?: string
  readonly start?: number
  readonly end?: number
}

export type IssuesSearchPatch = { readonly [K in keyof IssuesSearch]?: IssuesSearch[K] | undefined }

export type IssueDetailSearch = {
  readonly projectId?: string
  readonly environment?: string
  readonly query?: string
  readonly range?: IssueRange
  readonly start?: number
  readonly end?: number
  readonly eventId?: string
  readonly panel?: "event" | "events"
  readonly drawer?: "distributions"
  readonly tagKey?: string
  readonly tagSort?: IssueTagSort
}

export type IssueDetailSearchPatch = {
  readonly [K in keyof IssueDetailSearch]?: IssueDetailSearch[K] | undefined
}

const decode = <A, I>(schema: Schema.Codec<A, I>) => {
  const parse = Schema.decodeUnknownOption(schema)
  return (value: unknown): A | undefined => Option.getOrUndefined(parse(value))
}

const parseStatus = decode(IssueViewStatusSchema)
const parseSort = decode(IssueSortSchema)
const parseTrend = decode(IssueTrendRangeSchema)
const parseRange = decode(IssueRangeSchema)
const parseTagSort = decode(IssueTagSortSchema)
const parseEventId = decode(EventIdSchema)
const nonEmpty = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined)

const parseTimestamp = (value: unknown) => {
  const time =
    typeof value === "number"
      ? value
      : typeof value === "string" && value !== ""
        ? Number(value)
        : Number.NaN
  return Number.isFinite(time) && time > 0 ? Math.floor(time) : undefined
}

function parseBaseSearch(search: Record<string, unknown>) {
  const projectId = parseProjectId(search.projectId)
  const environment = nonEmpty(search.environment)
  const range = parseRange(search.range)
  const start = range === "custom" ? parseTimestamp(search.start) : undefined
  const end = range === "custom" ? parseTimestamp(search.end) : undefined
  return {
    ...(projectId !== undefined ? { projectId } : {}),
    ...(environment !== undefined ? { environment } : {}),
    ...(range !== undefined ? { range } : {}),
    ...(start !== undefined && end !== undefined && start < end ? { start, end } : {}),
  }
}

export const parseIssuesSearch = (search: Record<string, unknown>): IssuesSearch => {
  const status = parseStatus(search.status)
  const view = ISSUE_FEED_VIEWS.find((candidate) => candidate === search.view)
  const query = typeof search.query === "string" ? search.query : undefined
  const sort = parseSort(search.sort)
  const trend = parseTrend(search.trend)
  const release = nonEmpty(search.release)
  return {
    ...parseBaseSearch(search),
    ...(status !== undefined ? { status } : {}),
    ...(view !== undefined ? { view } : {}),
    ...(query !== undefined ? { query } : {}),
    ...(sort !== undefined ? { sort } : {}),
    ...(trend !== undefined ? { trend } : {}),
    ...(release !== undefined ? { release } : {}),
  }
}

export const parseIssueDetailSearch = (search: Record<string, unknown>): IssueDetailSearch => {
  const query = nonEmpty(search.query)
  const eventId = parseEventId(search.eventId)
  const panel = search.panel === "events" ? ("events" as const) : undefined
  const drawer = search.drawer === "distributions" ? ("distributions" as const) : undefined
  const tagKey = nonEmpty(search.tagKey)
  const tagSort = parseTagSort(search.tagSort)
  return {
    ...parseBaseSearch(search),
    ...(query !== undefined ? { query } : {}),
    ...(eventId !== undefined ? { eventId } : {}),
    ...(panel !== undefined ? { panel } : {}),
    ...(drawer !== undefined ? { drawer } : {}),
    ...(tagKey !== undefined ? { tagKey } : {}),
    ...(tagSort !== undefined ? { tagSort } : {}),
  }
}

export const savedViewSearch = (view: SavedIssueView): IssuesSearch =>
  parseIssuesSearch({
    projectId: view.project_id,
    query: view.query,
    sort: Option.getOrUndefined(view.sort),
    range: Option.getOrUndefined(view.range),
    environment: Option.getOrUndefined(view.environment),
    status: Option.getOrUndefined(view.status),
    view: Option.getOrElse(view.view, () => "feed"),
    trend: Option.getOrUndefined(view.trend),
    start: Option.getOrUndefined(view.start),
    end: Option.getOrUndefined(view.end),
  })

export function issueListFilters(
  search: IssuesSearch,
  query: string,
): { readonly range: string; readonly filters: IssueListFilters } {
  const level =
    search.view === "errors" ? "error" : search.view === "warnings" ? "warning" : undefined
  const environments = search.environment?.split(",").filter(Boolean) ?? []
  const range = search.range ?? "7d"
  const filters: IssueListFilters = {
    ...(search.status === undefined || search.status === "all" ? {} : { status: search.status }),
    search: query,
    ...(level === undefined ? {} : { level }),
    ...(environments.length > 0 ? { environments } : {}),
    ...(search.release === undefined ? {} : { release: search.release }),
    ...(search.sort === undefined ? {} : { sort: search.sort }),
    ...(search.trend === undefined ? {} : { trend: search.trend }),
    range,
    ...(search.range === "custom" && search.start !== undefined && search.end !== undefined
      ? { start: search.start, end: search.end }
      : {}),
  }
  return { range, filters }
}
