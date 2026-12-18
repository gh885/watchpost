import { Option } from "effect"
import { assert, property, string as arbString } from "fast-check"
import { describe, expect, it } from "vite-plus/test"

import { parseIssueSearch } from "../src/search/parse.ts"
import { ISSUE_SEARCH_INVALID_TYPES, parseIssueSearchSyntax } from "../src/search/syntax.ts"

const diagnosticTypes = (query: string) =>
  parseIssueSearchSyntax(query).diagnostics.map((item) => item.type)

const expressionOf = (query: string) => parseIssueSearch(Option.some(query)).parsed.expression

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

    expect(parseIssueSearchSyntax("-level:error").diagnostics).toEqual([])
    expect(parseIssueSearchSyntax("hello world").tokens).toMatchObject([
      { kind: "text", value: "hello world", quoted: false },
    ])
  })

  it("拒绝非法枚举、数值、日期与 has 值", () => {
    expect(diagnosticTypes("level:")).toEqual([ISSUE_SEARCH_INVALID_TYPES.missingValue])
    expect(diagnosticTypes("level:>error")).toEqual([ISSUE_SEARCH_INVALID_TYPES.invalidLevelValue])
    expect(diagnosticTypes('level:"unclosed')).toEqual([ISSUE_SEARCH_INVALID_TYPES.mustBeQuoted])
    expect(diagnosticTypes("is:banana")).toEqual([ISSUE_SEARCH_INVALID_TYPES.invalidIsValue])
    expect(diagnosticTypes("is:[resolved]")).toEqual([ISSUE_SEARCH_INVALID_TYPES.inListForIs])
    expect(diagnosticTypes("priority:urgent")).toEqual([
      ISSUE_SEARCH_INVALID_TYPES.invalidPriorityValue,
    ])
    expect(diagnosticTypes("status:banana")).toEqual([
      ISSUE_SEARCH_INVALID_TYPES.invalidStatusValue,
    ])
    expect(diagnosticTypes("level:[error,]")).toEqual([ISSUE_SEARCH_INVALID_TYPES.emptyListValue])
    expect(diagnosticTypes("times_seen:>1t")).toEqual([ISSUE_SEARCH_INVALID_TYPES.invalidNumber])
    expect(diagnosticTypes("times_seen:<hello")).toEqual([ISSUE_SEARCH_INVALID_TYPES.invalidNumber])
    expect(diagnosticTypes("user_count:>1k")).toEqual([])
    expect(diagnosticTypes("first_seen:foo")).toEqual([ISSUE_SEARCH_INVALID_TYPES.invalidDate])
    expect(diagnosticTypes("has:[a,b]")).toEqual([ISSUE_SEARCH_INVALID_TYPES.invalidHasValue])
    expect(diagnosticTypes("count():>1")).toEqual([ISSUE_SEARCH_INVALID_TYPES.invalidKey])
    expect(diagnosticTypes("level:error\npriority:high")).toEqual([
      ISSUE_SEARCH_INVALID_TYPES.parseError,
    ])
  })

  it("支持布尔组合、括号、任意事件标签与高级字段", () => {
    expect(diagnosticTypes("level:error AND priority:high")).toEqual([])
    expect(diagnosticTypes("level:error OR priority:high")).toEqual([])
    expect(diagnosticTypes("(level:error OR priority:high) is:unresolved")).toEqual([])
    expect(diagnosticTypes("foo:bar release:1.0 has:server")).toEqual([])
    expect(diagnosticTypes("tags[level]:error")).toEqual([])
  })

  it("按 AND 高于 OR 的优先级构建表达式树", () => {
    expect(expressionOf("level:error OR priority:high AND is:unresolved")).toEqual({
      kind: "group",
      operator: "or",
      children: [
        { kind: "condition", condition: { kind: "level", values: ["error"], negated: false } },
        {
          kind: "group",
          operator: "and",
          children: [
            {
              kind: "condition",
              condition: { kind: "priority", values: ["high"], negated: false },
            },
            {
              kind: "condition",
              condition: { kind: "status", values: ["unresolved"], negated: false },
            },
          ],
        },
      ],
    })

    expect(expressionOf("(level:error OR priority:high) is:unresolved")).toEqual({
      kind: "group",
      operator: "and",
      children: [
        {
          kind: "group",
          operator: "or",
          children: [
            { kind: "condition", condition: { kind: "level", values: ["error"], negated: false } },
            {
              kind: "condition",
              condition: { kind: "priority", values: ["high"], negated: false },
            },
          ],
        },
        {
          kind: "condition",
          condition: { kind: "status", values: ["unresolved"], negated: false },
        },
      ],
    })
  })

  it("高阶字段映射为语义条件", () => {
    expect(expressionOf("times_seen:>1k")).toEqual({
      kind: "condition",
      condition: { kind: "numeric", field: "times_seen", operator: ">", value: 1000 },
    })
    expect(expressionOf("!times_seen:>1k")).toEqual({
      kind: "condition",
      condition: { kind: "numeric", field: "times_seen", operator: "<=", value: 1000 },
    })
    expect(expressionOf("user_count:[1,2]")).toEqual({
      kind: "condition",
      condition: { kind: "numeric-in", field: "user_count", values: [1, 2], negated: false },
    })
    expect(expressionOf("first_seen:-24h")).toEqual({
      kind: "condition",
      condition: { kind: "date-relative", field: "first_seen", sign: "-", seconds: 86400 },
    })
    expect(expressionOf("last_seen:>2024-01-01T00:00:00Z")).toEqual({
      kind: "condition",
      condition: {
        kind: "date-range",
        field: "last_seen",
        range: { from: { at: 1704067200000, inclusive: false } },
      },
    })
    expect(expressionOf("server:example.com !has:release")).toEqual({
      kind: "group",
      operator: "and",
      children: [
        {
          kind: "condition",
          condition: {
            kind: "tag",
            key: "server",
            values: ["example.com"],
            negated: false,
          },
        },
        { kind: "condition", condition: { kind: "has", key: "release", negated: true } },
      ],
    })
    expect(expressionOf("is:assigned assigned:none")).toEqual({
      kind: "group",
      operator: "and",
      children: [
        { kind: "condition", condition: { kind: "assigned", negated: false } },
        { kind: "condition", condition: { kind: "assigned", negated: true } },
      ],
    })
  })

  it("非法 token 跳过语义构建，合法部分仍生成条件", () => {
    const result = parseIssueSearch(Option.some("level:nope priority:high"))
    expect(result.diagnostics).toHaveLength(1)
    expect(result.parsed.expression).toEqual({
      kind: "condition",
      condition: { kind: "priority", values: ["high"], negated: false },
    })
  })

  it("任意字符串都不抛错，诊断与非法 token 一一对应且结果可序列化", () => {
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
        expect(() => JSON.stringify(result.parsed.expression)).not.toThrow()
      }),
    )
  })
})
