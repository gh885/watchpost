import {
  parseEventSearchSyntax,
  parseIssueSearchSyntax,
  splitIssueSearchFreeText,
  type IssueSearchSyntaxResult,
  type IssueSearchSyntaxToken,
  type IssueSearchTokenInvalid,
} from "@watchpost/contract"

import type { SearchToken } from "@/components/search/query.ts"

type SearchSyntaxParser = (query: string) => IssueSearchSyntaxResult

const withInvalid = <T extends object>(
  token: T,
  invalid: IssueSearchTokenInvalid | null,
): T & { readonly invalid?: IssueSearchTokenInvalid } =>
  invalid === null ? token : { ...token, invalid }

const mapSyntaxToken = (token: IssueSearchSyntaxToken): readonly SearchToken[] => {
  if (token.kind === "filter") {
    const operator = token.operator === "" || token.operator === "=" ? undefined : token.operator
    return [
      withInvalid(
        {
          type: "filter" as const,
          key: token.key,
          value: token.value,
          negated: token.negated,
          ...(operator === undefined ? {} : { operator }),
          ...(token.explicit === true ? { explicit: true } : {}),
        },
        token.invalid,
      ),
    ]
  }
  if (token.kind === "raw") {
    return [
      withInvalid(
        {
          type: "raw" as const,
          value: token.value,
        },
        token.invalid,
      ),
    ]
  }
  if (token.quoted) {
    if (token.value === "") return []
    return [
      withInvalid(
        {
          type: "text" as const,
          value: token.value,
        },
        token.invalid,
      ),
    ]
  }
  if (token.invalid !== null) {
    return [
      withInvalid(
        {
          type: "raw" as const,
          value: token.value,
        },
        token.invalid,
      ),
    ]
  }
  return splitIssueSearchFreeText(token.value).map((word) => ({
    type: "text" as const,
    value: word,
  }))
}

function parseTokens(query: string, parseSyntax: SearchSyntaxParser): SearchToken[] {
  const syntax = parseSyntax(query)
  if (syntax.kind === "syntax-error") {
    const value = query.trim()
    return value === ""
      ? []
      : [
          {
            type: "raw",
            value,
            invalid: {
              type: syntax.diagnostic.type,
              reason: syntax.diagnostic.reason,
            },
          },
        ]
  }
  return syntax.tokens.flatMap(mapSyntaxToken)
}

export const parseIssueSearchTokens = (query: string): SearchToken[] =>
  parseTokens(query, parseIssueSearchSyntax)

export const parseEventSearchTokens = (query: string): SearchToken[] =>
  parseTokens(query, parseEventSearchSyntax)
