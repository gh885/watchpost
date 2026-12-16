import { LEVEL_VALUES, type Level } from "@watchpost/events/interfaces"
import { Option } from "effect"

import {
  ISSUE_PRIORITY_VALUES,
  ISSUE_STATUS_VALUES,
  type IssuePriority,
  type IssueStatus,
} from "../issue/model.ts"
import { tokenizeSearchQuery } from "./query.ts"

export interface ParsedIssueSearch {
  readonly texts: readonly string[]
  readonly excludedTexts: readonly string[]
  readonly statuses: readonly IssueStatus[]
  readonly excludedStatuses: readonly IssueStatus[]
  readonly levels: readonly Level[]
  readonly excludedLevels: readonly Level[]
  readonly priorities: readonly IssuePriority[]
  readonly excludedPriorities: readonly IssuePriority[]
  readonly environments: readonly string[]
  readonly excludedEnvironments: readonly string[]
  readonly assigneeIds: readonly string[]
  readonly excludedAssigneeIds: readonly string[]
  readonly requireAssigned: boolean
  readonly requireUnassigned: boolean
  readonly requireNew: boolean
  readonly excludeNew: boolean
  readonly requireOngoing: boolean
  readonly excludeOngoing: boolean
  readonly requireEscalating: boolean
  readonly excludeEscalating: boolean
  readonly requireRegressed: boolean
  readonly excludeRegressed: boolean
}

type MutableSearch = {
  -readonly [K in keyof ParsedIssueSearch]: ParsedIssueSearch[K] extends readonly (infer U)[]
    ? U[]
    : ParsedIssueSearch[K]
}

type FlagKey = {
  [K in keyof MutableSearch]: MutableSearch[K] extends boolean ? K : never
}[keyof MutableSearch]

const IS_FLAGS = new Map<string, readonly [FlagKey, FlagKey]>([
  ["assigned", ["requireAssigned", "requireUnassigned"]],
  ["unassigned", ["requireUnassigned", "requireAssigned"]],
  ["new", ["requireNew", "excludeNew"]],
  ["ongoing", ["requireOngoing", "excludeOngoing"]],
  ["escalating", ["requireEscalating", "excludeEscalating"]],
  ["regressed", ["requireRegressed", "excludeRegressed"]],
])

const isOneOf = <T extends string>(values: readonly T[], value: string): value is T =>
  (values as readonly string[]).includes(value)

const pushNegated = <T>(included: T[], excluded: T[], negated: boolean, value: T) => {
  const target = negated ? excluded : included
  if (!target.includes(value)) target.push(value)
}

export function parseIssueSearch(search: Option.Option<string>): ParsedIssueSearch {
  const parsed: MutableSearch = {
    texts: [],
    excludedTexts: [],
    statuses: [],
    excludedStatuses: [],
    levels: [],
    excludedLevels: [],
    priorities: [],
    excludedPriorities: [],
    environments: [],
    excludedEnvironments: [],
    assigneeIds: [],
    excludedAssigneeIds: [],
    requireAssigned: false,
    requireUnassigned: false,
    requireNew: false,
    excludeNew: false,
    requireOngoing: false,
    excludeOngoing: false,
    requireEscalating: false,
    excludeEscalating: false,
    requireRegressed: false,
    excludeRegressed: false,
  }

  for (const token of tokenizeSearchQuery(Option.getOrElse(search, () => ""))) {
    if (token.type === "text") {
      pushNegated(parsed.texts, parsed.excludedTexts, token.negated, token.value)
      continue
    }
    const { negated, value } = token
    const lowered = value.toLowerCase()
    switch (token.key.toLowerCase()) {
      case "is": {
        const flag = IS_FLAGS.get(lowered)
        if (flag !== undefined) parsed[negated ? flag[1] : flag[0]] = true
        else if (isOneOf(ISSUE_STATUS_VALUES, lowered)) {
          pushNegated(parsed.statuses, parsed.excludedStatuses, negated, lowered)
        }
        break
      }
      case "level":
        if (isOneOf(LEVEL_VALUES, lowered)) {
          pushNegated(parsed.levels, parsed.excludedLevels, negated, lowered)
        }
        break
      case "priority":
        if (isOneOf(ISSUE_PRIORITY_VALUES, lowered)) {
          pushNegated(parsed.priorities, parsed.excludedPriorities, negated, lowered)
        }
        break
      case "environment":
        pushNegated(parsed.environments, parsed.excludedEnvironments, negated, value)
        break
      case "assigned":
        if (lowered === "none") parsed[negated ? "requireAssigned" : "requireUnassigned"] = true
        else pushNegated(parsed.assigneeIds, parsed.excludedAssigneeIds, negated, value)
        break
    }
  }
  return parsed
}
