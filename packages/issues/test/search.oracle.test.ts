import { assert, describe, it } from "@effect/vitest"
import { Option, Schema } from "effect"

import { parseEventSearch, parseEventSearchSyntax } from "../src/search/events.ts"
import { parseIssueSearch } from "../src/search/parse.ts"
import {
  effectiveSearchOperator,
  ISSUE_SEARCH_INVALID_TYPES,
  parseIssueSearchSyntax,
  type IssueSearchSyntaxResult,
  type SearchExpressionNode,
} from "../src/search/syntax.ts"
import { comparisonDateRange, specificDateRange } from "../src/search/value.ts"

const diagnosticTypes = (query: string) =>
  parseIssueSearchSyntax(query).diagnostics.map((item) => item.type)

const expressionOf = (query: string) => parseIssueSearch(Option.some(query)).parsed.expression

const assertFlattenedExpression = <C>(node: SearchExpressionNode<C> | null) => {
  if (node === null || node.kind === "condition") return
  assert.isAbove(node.children.length, 1, "group 节点必须至少包含两个子节点")
  for (const child of node.children) {
    if (child.kind === "group") {
      assert.notStrictEqual(child.operator, node.operator, "同操作符 group 不应嵌套未扁平化")
      assertFlattenedExpression(child)
    }
  }
}

const assertSyntaxResultInvariants = (syntax: IssueSearchSyntaxResult) => {
  const invalidTokens = syntax.tokens.filter((token) => token.invalid !== null)
  if (syntax.syntaxError === null) {
    assert.strictEqual(syntax.diagnostics.length, invalidTokens.length)
  } else {
    assert.deepStrictEqual(syntax.tokens, [])
    assert.deepStrictEqual(syntax.diagnostics, [syntax.syntaxError])
  }
}

const QueryFragmentSchema = Schema.Literals([
  "level:error",
  "!level:warning",
  "level:invalid_val",
  "is:unresolved",
  "!is:assigned",
  "is:[resolved]",
  "priority:high",
  "status:archived",
  "times_seen:>1k",
  "!times_seen:<=50",
  "user_count:[1,2]",
  "first_seen:-24h",
  "last_seen:>2024-01-01T00:00:00Z",
  "timestamp:2024-06-15",
  "event.type:error",
  "event.type:bogus",
  "has:release",
  "has:is",
  "has:[a,b]",
  'environment:"prod \\"west\\""',
  'tags[level]:"custom val"',
  "tags[is]:unresolved",
  "AND",
  "OR",
  "(",
  ")",
  '"free phrase"',
  "checkout",
  'level:"unclosed',
  "level:",
  "count():>1",
])

const AdversarialQuerySchema = Schema.Array(QueryFragmentSchema).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(8),
)

const ArbitraryShortStringSchema = Schema.String.check(Schema.isMaxLength(80))

const IssueOnlyKeySchema = Schema.Literals([
  "is",
  "status",
  "priority",
  "issue.priority",
  "assigned",
  "times_seen",
  "user_count",
  "first_seen",
  "last_seen",
  "age",
])

const SafeWordSchema = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9_-]{0,12}$/u))

const ComparisonOperatorSchema = Schema.Literals(["", "=", "!=", ">", ">=", "<", "<="])

const ValidCalendarDateSchema = Schema.Struct({
  year: Schema.Int.check(Schema.isBetween({ minimum: 2000, maximum: 2035 })),
  month: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 12 })),
  day: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 28 })),
})

const pad2 = (n: number): string => String(n).padStart(2, "0")

describe("Issue 搜索 Sentry 语法解析契约", () => {
  it("按 Sentry 规则解析引号、转义、否定与文本", () => {
    const quoted = parseIssueSearchSyntax('environment:"prod \\"west\\""')
    assert.deepStrictEqual(quoted.diagnostics, [])
    assert.strictEqual(quoted.tokens.length, 1)
    assert.include(quoted.tokens[0], {
      kind: "filter",
      key: "environment",
      value: 'prod "west"',
      negated: false,
    })

    const negated = parseIssueSearchSyntax("!level:error")
    assert.deepStrictEqual(negated.diagnostics, [])
    assert.include(negated.tokens[0], {
      kind: "filter",
      key: "level",
      value: "error",
      negated: true,
    })

    assert.deepStrictEqual(parseIssueSearchSyntax("-level:error").diagnostics, [])
    assert.include(parseIssueSearchSyntax("hello world").tokens[0], {
      kind: "text",
      value: "hello world",
      quoted: false,
    })
  })

  it("拒绝非法枚举、数值、日期与 has 值", () => {
    assert.deepStrictEqual(diagnosticTypes("level:"), [ISSUE_SEARCH_INVALID_TYPES.missingValue])
    assert.deepStrictEqual(diagnosticTypes("level:>error"), [
      ISSUE_SEARCH_INVALID_TYPES.invalidLevelValue,
    ])
    assert.deepStrictEqual(diagnosticTypes('level:"unclosed'), [
      ISSUE_SEARCH_INVALID_TYPES.mustBeQuoted,
    ])
    assert.deepStrictEqual(diagnosticTypes("is:banana"), [
      ISSUE_SEARCH_INVALID_TYPES.invalidIsValue,
    ])
    assert.deepStrictEqual(diagnosticTypes("is:[resolved]"), [
      ISSUE_SEARCH_INVALID_TYPES.inListForIs,
    ])
    assert.deepStrictEqual(diagnosticTypes("priority:urgent"), [
      ISSUE_SEARCH_INVALID_TYPES.invalidPriorityValue,
    ])
    assert.deepStrictEqual(diagnosticTypes("status:banana"), [
      ISSUE_SEARCH_INVALID_TYPES.invalidStatusValue,
    ])
    assert.deepStrictEqual(diagnosticTypes("level:[error,]"), [
      ISSUE_SEARCH_INVALID_TYPES.emptyListValue,
    ])
    assert.deepStrictEqual(diagnosticTypes("times_seen:>1t"), [
      ISSUE_SEARCH_INVALID_TYPES.invalidNumber,
    ])
    assert.deepStrictEqual(diagnosticTypes("times_seen:<hello"), [
      ISSUE_SEARCH_INVALID_TYPES.invalidNumber,
    ])
    assert.deepStrictEqual(diagnosticTypes("user_count:>1k"), [])
    assert.deepStrictEqual(diagnosticTypes("first_seen:foo"), [
      ISSUE_SEARCH_INVALID_TYPES.invalidDate,
    ])
    assert.deepStrictEqual(diagnosticTypes("has:[a,b]"), [
      ISSUE_SEARCH_INVALID_TYPES.invalidHasValue,
    ])
    assert.deepStrictEqual(diagnosticTypes("count():>1"), [ISSUE_SEARCH_INVALID_TYPES.invalidKey])
    assert.deepStrictEqual(diagnosticTypes("level:error\npriority:high"), [
      ISSUE_SEARCH_INVALID_TYPES.parseError,
    ])
  })

  it("支持布尔组合、括号、任意事件标签与高级字段", () => {
    assert.deepStrictEqual(diagnosticTypes("level:error AND priority:high"), [])
    assert.deepStrictEqual(diagnosticTypes("level:error OR priority:high"), [])
    assert.deepStrictEqual(diagnosticTypes("(level:error OR priority:high) is:unresolved"), [])
    assert.deepStrictEqual(diagnosticTypes("foo:bar release:1.0 has:server"), [])
    assert.deepStrictEqual(diagnosticTypes("tags[level]:error"), [])
  })

  it("按 AND 高于 OR 的优先级构建表达式树", () => {
    assert.deepStrictEqual(expressionOf("level:error OR priority:high AND is:unresolved"), {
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

    assert.deepStrictEqual(expressionOf("(level:error OR priority:high) is:unresolved"), {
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
    assert.deepStrictEqual(expressionOf("times_seen:>1k"), {
      kind: "condition",
      condition: { kind: "numeric", field: "times_seen", operator: ">", value: 1000 },
    })
    assert.deepStrictEqual(expressionOf("!times_seen:>1k"), {
      kind: "condition",
      condition: { kind: "numeric", field: "times_seen", operator: "<=", value: 1000 },
    })
    assert.deepStrictEqual(expressionOf("user_count:[1,2]"), {
      kind: "condition",
      condition: { kind: "numeric-in", field: "user_count", values: [1, 2], negated: false },
    })
    assert.deepStrictEqual(expressionOf("first_seen:-24h"), {
      kind: "condition",
      condition: { kind: "date-relative", field: "first_seen", sign: "-", seconds: 86400 },
    })
    assert.deepStrictEqual(expressionOf("last_seen:>2024-01-01T00:00:00Z"), {
      kind: "condition",
      condition: {
        kind: "date-range",
        field: "last_seen",
        range: { from: { at: 1704067200000, inclusive: false } },
      },
    })
    assert.deepStrictEqual(expressionOf("server:example.com !has:release"), {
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
    assert.deepStrictEqual(expressionOf("is:assigned assigned:none"), {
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
    assert.strictEqual(result.diagnostics.length, 1)
    assert.deepStrictEqual(result.parsed.expression, {
      kind: "condition",
      condition: { kind: "priority", values: ["high"], negated: false },
    })
  })

  it.prop(
    "任意字符串对 Issue 与 Event 解析器均不抛错、诊断与非法 token 一一对应且 AST 扁平可序列化",
    [ArbitraryShortStringSchema],
    ([query]) => {
      assertSyntaxResultInvariants(parseIssueSearchSyntax(query))
      assertSyntaxResultInvariants(parseEventSearchSyntax(query))

      const issueResult = parseIssueSearch(Option.some(query))
      assertFlattenedExpression(issueResult.parsed.expression)
      assert.doesNotThrow(() => {
        JSON.stringify(issueResult.parsed.expression)
      })

      const eventResult = parseEventSearch(Option.some(query))
      assertFlattenedExpression(eventResult.parsed.expression)
      assert.doesNotThrow(() => {
        JSON.stringify(eventResult.parsed.expression)
      })
    },
  )

  it.prop(
    "结构化对抗查询在 Issue 与 Event 解析器下均保持诊断一致、AST 扁平化且不抛错",
    [AdversarialQuerySchema],
    ([fragments]) => {
      const query = fragments.join(" ")
      assertSyntaxResultInvariants(parseIssueSearchSyntax(query))
      assertSyntaxResultInvariants(parseEventSearchSyntax(query))

      assertFlattenedExpression(parseIssueSearch(Option.some(query)).parsed.expression)
      assertFlattenedExpression(parseEventSearch(Option.some(query)).parsed.expression)
    },
  )

  it.prop(
    "Event 搜索严格拒绝 Issue 专有键与自由文本，而显式 tags[key] 始终解析为 tag",
    [IssueOnlyKeySchema, SafeWordSchema],
    ([issueKey, value]) => {
      const rejectedKey = parseEventSearchSyntax(`${issueKey}:${value}`)
      assert.isTrue(
        rejectedKey.diagnostics.some((item) => item.type === ISSUE_SEARCH_INVALID_TYPES.invalidKey),
        `Event 搜索应拒绝 Issue 专有键：${issueKey}`,
      )

      const rejectedFreeText = parseEventSearchSyntax(value)
      assert.isTrue(
        rejectedFreeText.diagnostics.some(
          (item) => item.type === ISSUE_SEARCH_INVALID_TYPES.freeText,
        ),
        `Event 搜索应拒绝自由文本：${value}`,
      )

      const explicitTag = parseEventSearch(Option.some(`tags[${issueKey}]:${value}`))
      assert.deepStrictEqual(explicitTag.diagnostics, [])
      assert.deepStrictEqual(explicitTag.parsed.expression, {
        kind: "condition",
        condition: {
          kind: "tag",
          key: issueKey.toLowerCase(),
          values: [value],
          negated: false,
        },
      })
    },
  )

  it.prop(
    "effectiveSearchOperator 满足双重否定对合律",
    [ComparisonOperatorSchema],
    ([operator]) => {
      const normalized = effectiveSearchOperator(operator, false)
      const negatedOnce = effectiveSearchOperator(operator, true)
      const negatedTwice = effectiveSearchOperator(negatedOnce, true)
      assert.notStrictEqual(negatedOnce, normalized)
      assert.strictEqual(negatedTwice, normalized)
    },
  )

  it.prop(
    "specificDateRange 与 comparisonDateRange 对合法日期保持区间不变量并拒绝非法日历日期",
    [ValidCalendarDateSchema, ComparisonOperatorSchema],
    ([{ year, month, day }, operator]) => {
      const dateStr = `${year}-${pad2(month)}-${pad2(day)}`
      const dayRange = specificDateRange(dateStr)
      assert.isNotNull(dayRange)
      if (dayRange.from !== undefined && dayRange.to !== undefined) {
        assert.isTrue(dayRange.from.inclusive)
        assert.isFalse(dayRange.to.inclusive)
        assert.strictEqual(dayRange.to.at - dayRange.from.at, 86_400_000)
      }

      const isoStr = `${dateStr}T12:30:00Z`
      const pointRange = specificDateRange(isoStr)
      assert.isNotNull(pointRange)
      if (pointRange.from !== undefined && pointRange.to !== undefined) {
        assert.isTrue(pointRange.from.inclusive)
        assert.isFalse(pointRange.to.inclusive)
        assert.strictEqual(pointRange.to.at - pointRange.from.at, 11 * 60_000)
      }

      const compared = comparisonDateRange(operator, isoStr)
      assert.isNotNull(compared)

      assert.isNull(specificDateRange("2023-02-29"))
      assert.isNull(specificDateRange(`${year}-13-01`))
      assert.isNull(specificDateRange(`${year}-${pad2(month)}-32`))
    },
  )
})
