import { LEVEL_VALUES, type Level } from "@watchpost/events/interfaces"
import { tokenizeSearchQuery } from "@watchpost/model"
import { Option } from "effect"

import {
  ISSUE_PRIORITY_VALUES,
  ISSUE_STATUS_VALUES,
  type IssuePriority,
  type IssueStatus,
} from "./issue-store.ts"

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

const isIssueStatus = (value: string): value is IssueStatus =>
  (ISSUE_STATUS_VALUES as readonly string[]).includes(value)

const isLevel = (value: string): value is Level =>
  (LEVEL_VALUES as readonly string[]).includes(value)

const isIssuePriority = (value: string): value is IssuePriority =>
  (ISSUE_PRIORITY_VALUES as readonly string[]).includes(value)

function pushUnique<T>(list: T[], value: T) {
  if (!list.includes(value)) list.push(value)
}

function pushNegated<T>(included: T[], excluded: T[], negated: boolean, value: T) {
  pushUnique(negated ? excluded : included, value)
}

export function parseIssueSearch(search: Option.Option<string>): ParsedIssueSearch {
  const texts: string[] = []
  const excludedTexts: string[] = []
  const statuses: IssueStatus[] = []
  const excludedStatuses: IssueStatus[] = []
  const levels: Level[] = []
  const excludedLevels: Level[] = []
  const priorities: IssuePriority[] = []
  const excludedPriorities: IssuePriority[] = []
  const environments: string[] = []
  const excludedEnvironments: string[] = []
  const assigneeIds: string[] = []
  const excludedAssigneeIds: string[] = []
  let requireAssigned = false
  let requireUnassigned = false
  let requireNew = false
  let excludeNew = false
  let requireOngoing = false
  let excludeOngoing = false
  let requireEscalating = false
  let excludeEscalating = false
  let requireRegressed = false
  let excludeRegressed = false

  for (const token of tokenizeSearchQuery(Option.getOrElse(search, () => ""))) {
    if (token.type === "text") {
      pushNegated(texts, excludedTexts, token.negated, token.value)
      continue
    }
    const { negated, value } = token
    const key = token.key.toLowerCase()
    if (key === "is") {
      const lowered = value.toLowerCase()
      if (lowered === "assigned") {
        if (negated) requireUnassigned = true
        else requireAssigned = true
      } else if (lowered === "unassigned") {
        if (negated) requireAssigned = true
        else requireUnassigned = true
      } else if (lowered === "new") {
        if (negated) excludeNew = true
        else requireNew = true
      } else if (lowered === "ongoing") {
        if (negated) excludeOngoing = true
        else requireOngoing = true
      } else if (lowered === "escalating") {
        if (negated) excludeEscalating = true
        else requireEscalating = true
      } else if (lowered === "regressed") {
        if (negated) excludeRegressed = true
        else requireRegressed = true
      } else if (isIssueStatus(lowered)) {
        pushNegated(statuses, excludedStatuses, negated, lowered)
      }
    } else if (key === "level") {
      const lowered = value.toLowerCase()
      if (isLevel(lowered)) {
        pushNegated(levels, excludedLevels, negated, lowered)
      }
    } else if (key === "priority") {
      const lowered = value.toLowerCase()
      if (isIssuePriority(lowered)) {
        pushNegated(priorities, excludedPriorities, negated, lowered)
      }
    } else if (key === "environment") {
      pushNegated(environments, excludedEnvironments, negated, value)
    } else if (key === "assigned") {
      if (value.toLowerCase() === "none") {
        if (negated) requireAssigned = true
        else requireUnassigned = true
      } else {
        pushNegated(assigneeIds, excludedAssigneeIds, negated, value)
      }
    }
  }

  return {
    texts,
    excludedTexts,
    statuses,
    excludedStatuses,
    levels,
    excludedLevels,
    priorities,
    excludedPriorities,
    environments,
    excludedEnvironments,
    assigneeIds,
    excludedAssigneeIds,
    requireAssigned,
    requireUnassigned,
    requireNew,
    excludeNew,
    requireOngoing,
    excludeOngoing,
    requireEscalating,
    excludeEscalating,
    requireRegressed,
    excludeRegressed,
  }
}
