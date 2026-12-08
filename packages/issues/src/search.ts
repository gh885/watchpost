import { LEVEL_VALUES, tokenizeSearchQuery, type Level } from "@watchpost/interfaces"

import {
  ISSUE_PRIORITY_VALUES,
  ISSUE_STATUS_VALUES,
  type IssuePriority,
  type IssueStatus,
} from "./issue-store.ts"

interface ParsedIssueSearch {
  readonly texts: ReadonlyArray<string>
  readonly excludedTexts: ReadonlyArray<string>
  readonly statuses: ReadonlyArray<IssueStatus>
  readonly excludedStatuses: ReadonlyArray<IssueStatus>
  readonly levels: ReadonlyArray<Level>
  readonly excludedLevels: ReadonlyArray<Level>
  readonly priorities: ReadonlyArray<IssuePriority>
  readonly excludedPriorities: ReadonlyArray<IssuePriority>
  readonly environments: ReadonlyArray<string>
  readonly excludedEnvironments: ReadonlyArray<string>
  readonly assigneeIds: ReadonlyArray<string>
  readonly excludedAssigneeIds: ReadonlyArray<string>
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

function pushUnique<T>(list: T[], value: T) {
  if (!list.includes(value)) list.push(value)
}

function pushNegated<T>(included: T[], excluded: T[], negated: boolean, value: T) {
  pushUnique(negated ? excluded : included, value)
}

export function parseIssueSearch(search: string | undefined): ParsedIssueSearch {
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

  for (const token of tokenizeSearchQuery(search ?? "")) {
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
      } else if ((ISSUE_STATUS_VALUES as ReadonlyArray<string>).includes(lowered)) {
        pushNegated(statuses, excludedStatuses, negated, lowered as IssueStatus)
      }
    } else if (key === "level") {
      const lowered = value.toLowerCase()
      if ((LEVEL_VALUES as ReadonlyArray<string>).includes(lowered)) {
        pushNegated(levels, excludedLevels, negated, lowered as Level)
      }
    } else if (key === "priority") {
      const lowered = value.toLowerCase()
      if ((ISSUE_PRIORITY_VALUES as ReadonlyArray<string>).includes(lowered)) {
        pushNegated(priorities, excludedPriorities, negated, lowered as IssuePriority)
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
