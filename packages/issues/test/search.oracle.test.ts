import { Option } from "effect"
import { assert, property, string as arbString } from "fast-check"
import { describe, expect, it } from "vite-plus/test"

import { parseIssueSearch } from "../src/search/parse.ts"
import { ISSUE_SEARCH_INVALID_TYPES, parseIssueSearchSyntax } from "../src/search/syntax.ts"

const diagnosticTypes = (query: string) =>
  parseIssueSearchSyntax(query).diagnostics.map((item) => item.type)

describe("Issue 搜索 Sentry 语法解析契约", () => {
  it("按 Sentry 规则解析引号、转义、否定与文本", () => {
    const quoted = parseIssueSearchSyntax('environment:"prod \\"west\\""')
    expect(quoted.diagnostics).toEqual([])
    expect(quoted.tokens).toMatchObject([
      { kind: "filter", key: "environment", value: 'prod "west"', negated: false },
    ])

    const negated = parseIssueSearchSyntax("!level:error")
    expect(negated.diagnostics).toEqual([])
    expect(negated.tokens).toMatchObject([
      { kind: "filter", key: "level", value: "error", negated: true },
    ])

    expect(parseIssueSearchSyntax("-level:error").diagnostics[0]?.type).toBe(
      ISSUE_SEARCH_INVALID_TYPES.invalidKey,
    )
    expect(parseIssueSearchSyntax("hello world").tokens).toMatchObject([
      { kind: "text", value: "hello world", quoted: false },
    ])
  })

  it("拒绝不支持的字段、空值、错误引号与枚举值", () => {
    expect(diagnosticTypes("foo:bar")).toEqual([ISSUE_SEARCH_INVALID_TYPES.invalidKey])
    expect(diagnosticTypes("tags[level]:error")).toEqual([ISSUE_SEARCH_INVALID_TYPES.invalidKey])
    expect(diagnosticTypes("level:")).toEqual([ISSUE_SEARCH_INVALID_TYPES.missingValue])
    expect(diagnosticTypes("level:>error")).toEqual([ISSUE_SEARCH_INVALID_TYPES.invalidLevelValue])
    expect(diagnosticTypes('level:"unclosed')).toEqual([ISSUE_SEARCH_INVALID_TYPES.mustBeQuoted])
    expect(diagnosticTypes("is:banana")).toEqual([ISSUE_SEARCH_INVALID_TYPES.invalidIsValue])
    expect(diagnosticTypes("is:[resolved]")).toEqual([ISSUE_SEARCH_INVALID_TYPES.inListForIs])
    expect(diagnosticTypes("priority:urgent")).toEqual([
      ISSUE_SEARCH_INVALID_TYPES.invalidPriorityValue,
    ])
    expect(diagnosticTypes("level:[error,]")).toEqual([ISSUE_SEARCH_INVALID_TYPES.emptyListValue])
  })

  it("Issue 搜索拒绝逻辑运算符、括号与无法解析的输入", () => {
    expect(diagnosticTypes("level:error AND priority:high")).toEqual([
      ISSUE_SEARCH_INVALID_TYPES.andNotAllowed,
    ])
    expect(diagnosticTypes("level:error OR priority:high")).toEqual([
      ISSUE_SEARCH_INVALID_TYPES.orNotAllowed,
    ])
    expect(diagnosticTypes("(level:error)")).toEqual([
      ISSUE_SEARCH_INVALID_TYPES.parensNotAllowed,
      ISSUE_SEARCH_INVALID_TYPES.parensNotAllowed,
    ])
    expect(diagnosticTypes("level:error\npriority:high")).toEqual([
      ISSUE_SEARCH_INVALID_TYPES.parseError,
    ])
  })

  it("有效查询语义归并，非法查询不产生语义条件", () => {
    const valid = parseIssueSearch(
      Option.some("is:unassigned !level:error priority:high environment:prod checkout"),
    )
    expect(valid.diagnostics).toEqual([])
    expect(valid.parsed.requireUnassigned).toBe(true)
    expect(valid.parsed.excludedLevels).toEqual(["error"])
    expect(valid.parsed.priorities).toEqual(["high"])
    expect(valid.parsed.environments).toEqual(["prod"])
    expect(valid.parsed.texts).toEqual(["checkout"])

    const invalid = parseIssueSearch(Option.some("level:nope priority:high"))
    expect(invalid.diagnostics).toHaveLength(1)
    expect(invalid.parsed.levels).toEqual([])
    expect(invalid.parsed.priorities).toEqual(["high"])
  })

  it("任意字符串都不抛错，诊断与非法 token 一一对应且列表去重", () => {
    assert(
      property(arbString({ maxLength: 80 }), (query) => {
        const syntax = parseIssueSearchSyntax(query)
        const invalidTokens = syntax.tokens.filter((token) => token.invalid !== null)
        if (syntax.syntaxError === null) {
          expect(syntax.diagnostics).toHaveLength(invalidTokens.length)
        } else {
          expect(syntax.tokens).toEqual([])
          expect(syntax.diagnostics).toEqual([syntax.syntaxError])
        }
        const result = parseIssueSearch(Option.some(query))
        for (const list of [
          result.parsed.texts,
          result.parsed.statuses,
          result.parsed.levels,
          result.parsed.priorities,
          result.parsed.environments,
          result.parsed.assigneeIds,
        ]) {
          expect(new Set(list).size).toBe(list.length)
        }
      }),
    )
  })
})
