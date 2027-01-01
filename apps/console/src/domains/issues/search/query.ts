import {
  parseEventSearchSyntax,
  parseIssueSearchSyntax,
  splitIssueSearchFreeText,
  type IssueSearchSyntaxResult,
  type IssueSearchSyntaxToken,
} from "@watchpost/contract"
import type { Types } from "effect"

import type { SearchToken } from "@/components/search/query.ts"

type SearchSyntaxParser = (query: string) => IssueSearchSyntaxResult

const mapSyntaxToken = (token: IssueSearchSyntaxToken): readonly SearchToken[] => {
  const { value, invalid } = token
  if (token.kind === "filter") {
    const filter: Types.Mutable<SearchToken> = {
      type: "filter",
      key: token.key,
      value,
      negated: token.negated,
    }
    if (token.operator !== "" && token.operator !== "=") filter.operator = token.operator
    if (token.explicit === true) filter.explicit = true
    if (invalid !== null) filter.invalid = invalid
    return [filter]
  }
  if (token.kind === "text" && !token.quoted && invalid === null) {
    return splitIssueSearchFreeText(value).map((word) => ({ type: "text", value: word }))
  }
  const type = token.kind === "text" && token.quoted ? "text" : "raw"
  if (type === "text" && value === "") return []
  return [invalid === null ? { type, value } : { type, value, invalid }]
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
