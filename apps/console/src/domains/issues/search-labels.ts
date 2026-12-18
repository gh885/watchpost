import type { TFunction } from "i18next"

import type { SearchBarLabels } from "@/index.ts"

import { issueSearchErrorMessage } from "./search-errors.ts"

export function issueSearchLabels(t: TFunction<"issues">): SearchBarLabels {
  return {
    recentTab: t("search.recentTab"),
    allTab: t("search.allTab"),
    noFilterSelected: t("search.noFilterSelected"),
    filterDetailsHint: t("search.filterDetailsHint"),
    description: t("search.detailsDescription"),
    askAI: t("search.askAI"),
    feedback: t("feed.feedback"),
    clearAll: t("feed.clear"),
    loading: t("search.loading"),
    equals: t("search.equals"),
    doesNotEqual: t("search.doesNotEqual"),
    editKey: (token) =>
      t("search.editKey", { key: token.type === "filter" ? token.key : token.value }),
    editValue: (token) =>
      t("search.editValue", { key: token.type === "filter" ? token.key : token.value }),
    removeToken: (token) =>
      token.type === "filter"
        ? t("search.removeFilter", { key: token.key, value: token.value })
        : t("search.removeText", { value: token.value }),
    tokenError: (token) =>
      token.invalid === undefined
        ? ""
        : issueSearchErrorMessage(
            token.invalid,
            token.type === "filter" ? token.key : undefined,
            token.type === "filter" ? token.value : undefined,
            t,
          ),
  }
}
