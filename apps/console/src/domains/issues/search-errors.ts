import { ISSUE_SEARCH_INVALID_TYPES, type IssueSearchTokenInvalid } from "@watchpost/issues"
import type { TFunction } from "i18next"

export function issueSearchErrorMessage(
  error: IssueSearchTokenInvalid,
  key: string | undefined,
  value: string | undefined,
  t: TFunction<"issues">,
): string {
  const values = (error.expected ?? []).join(", ")
  switch (error.type) {
    case ISSUE_SEARCH_INVALID_TYPES.invalidKey:
      return t("search.errors.invalidKey", { key: key ?? "" })
    case ISSUE_SEARCH_INVALID_TYPES.missingValue:
      return t("search.errors.missingValue")
    case ISSUE_SEARCH_INVALID_TYPES.mustBeQuoted:
      return t("search.errors.mustBeQuoted")
    case ISSUE_SEARCH_INVALID_TYPES.emptyListValue:
      return t("search.errors.emptyListValue")
    case ISSUE_SEARCH_INVALID_TYPES.invalidIsValue:
      return t("search.errors.invalidIs", { value: value ?? "", values })
    case ISSUE_SEARCH_INVALID_TYPES.inListForIs:
      return t("search.errors.inListForIs")
    case ISSUE_SEARCH_INVALID_TYPES.invalidStatusValue:
      return t("search.errors.invalidStatus", { value: value ?? "", values })
    case ISSUE_SEARCH_INVALID_TYPES.invalidHasValue:
      return t("search.errors.invalidHas")
    case ISSUE_SEARCH_INVALID_TYPES.invalidNumber:
      return t("search.errors.invalidNumber", { key: key ?? "", value: value ?? "" })
    case ISSUE_SEARCH_INVALID_TYPES.invalidDate:
      return t("search.errors.invalidDate", { key: key ?? "", value: value ?? "" })
    case ISSUE_SEARCH_INVALID_TYPES.invalidEventType:
      return t("search.errors.invalidEventType", { value: value ?? "", values })
    case ISSUE_SEARCH_INVALID_TYPES.freeText:
      return t("search.errors.freeText")
    case ISSUE_SEARCH_INVALID_TYPES.invalidPriorityValue:
      return t("search.errors.invalidPriority", { value: value ?? "", values })
    case ISSUE_SEARCH_INVALID_TYPES.invalidLevelValue:
      return t("search.errors.invalidLevel", { value: value ?? "", values })
    case ISSUE_SEARCH_INVALID_TYPES.parseError:
      return t("search.errors.parse")
    default:
      return error.reason
  }
}
