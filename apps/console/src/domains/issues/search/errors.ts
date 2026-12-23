import { ISSUE_SEARCH_INVALID_TYPES, type IssueSearchTokenInvalid } from "@watchpost/contract"
import type { TFunction } from "i18next"

import type { SearchToken } from "@/components/search/query.ts"

function invalidValueMessage(
  error: IssueSearchTokenInvalid,
  value: string,
  values: string,
  t: TFunction<"issues">,
): string | undefined {
  switch (error.type) {
    case ISSUE_SEARCH_INVALID_TYPES.invalidIsValue:
      return t("search.errors.invalidIs", { value, values })
    case ISSUE_SEARCH_INVALID_TYPES.invalidStatusValue:
      return t("search.errors.invalidStatus", { value, values })
    case ISSUE_SEARCH_INVALID_TYPES.invalidEventType:
      return t("search.errors.invalidEventType", { value, values })
    case ISSUE_SEARCH_INVALID_TYPES.invalidPriorityValue:
      return t("search.errors.invalidPriority", { value, values })
    case ISSUE_SEARCH_INVALID_TYPES.invalidLevelValue:
      return t("search.errors.invalidLevel", { value, values })
    case ISSUE_SEARCH_INVALID_TYPES.invalidIssueCategory:
      return t("search.errors.invalidIssueCategory", { value, values })
    case ISSUE_SEARCH_INVALID_TYPES.invalidIssueType:
      return t("search.errors.invalidIssueType", { value, values })
    default:
      return undefined
  }
}

export function issueSearchErrorMessage(
  error: IssueSearchTokenInvalid,
  key: string | undefined,
  value: string | undefined,
  t: TFunction<"issues">,
): string {
  const values = (error.expected ?? []).join(", ")
  const invalidValue = invalidValueMessage(error, value ?? "", values, t)
  if (invalidValue !== undefined) return invalidValue
  switch (error.type) {
    case ISSUE_SEARCH_INVALID_TYPES.invalidKey:
      return t("search.errors.invalidKey", { key: key ?? "" })
    case ISSUE_SEARCH_INVALID_TYPES.missingValue:
      return t("search.errors.missingValue")
    case ISSUE_SEARCH_INVALID_TYPES.mustBeQuoted:
      return t("search.errors.mustBeQuoted")
    case ISSUE_SEARCH_INVALID_TYPES.emptyListValue:
      return t("search.errors.emptyListValue")
    case ISSUE_SEARCH_INVALID_TYPES.inListForIs:
      return t("search.errors.inListForIs")
    case ISSUE_SEARCH_INVALID_TYPES.invalidHasValue:
      return t("search.errors.invalidHas")
    case ISSUE_SEARCH_INVALID_TYPES.invalidNumber:
      return t("search.errors.invalidNumber", { key: key ?? "", value: value ?? "" })
    case ISSUE_SEARCH_INVALID_TYPES.invalidDate:
      return t("search.errors.invalidDate", { key: key ?? "", value: value ?? "" })
    case ISSUE_SEARCH_INVALID_TYPES.freeText:
      return t("search.errors.freeText")
    case ISSUE_SEARCH_INVALID_TYPES.parseError:
      return t("search.errors.parse")
    default:
      return error.reason
  }
}

export function formatIssueSearchTokenError(
  token: SearchToken,
  t: TFunction<"issues">,
): string | undefined {
  if (token.invalid === undefined) return undefined
  return issueSearchErrorMessage(
    token.invalid,
    token.type === "filter" ? token.key : undefined,
    token.type === "filter" ? token.value : undefined,
    t,
  )
}
