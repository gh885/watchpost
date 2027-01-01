import { assert, describe, it } from "@effect/vitest"
import {
  ISSUE_SEARCH_INVALID_TYPES,
  comparisonDateRange,
  effectiveSearchOperator,
  parseEventSearch,
  parseEventSearchSyntax,
  specificDateRange,
  type IssueSearchSyntaxResult,
  type SearchExpressionNode,
} from "@watchpost/search"
import { Option, Result, Schema } from "effect"

import { parseIssueSearch } from "../src/issue/search/parse.ts"
import { parseIssueSearchSyntax } from "../src/issue/search/syntax.ts"

const syntaxDiagnostics = (syntax: IssueSearchSyntaxResult) =>
  syntax.kind === "syntax-error" ? [syntax.diagnostic] : syntax.diagnostics

const syntaxTokens = (syntax: IssueSearchSyntaxResult) =>
  syntax.kind === "tokens" ? syntax.tokens : []

const diagnosticTypes = (query: string) =>
  syntaxDiagnostics(parseIssueSearchSyntax(query)).map((item) => item.type)

const expressionOf = (query: string) =>
  Result.getOrThrow(parseIssueSearch(Option.some(query))).expression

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
  if (syntax.kind === "syntax-error") {
    assert.isDefined(syntax.diagnostic)
    return
  }
  const invalidTokens = syntax.tokens.filter((token) => token.invalid !== null)
  assert.strictEqual(syntax.diagnostics.length, invalidTokens.length)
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

const RESERVED_BOOLEAN_KEYWORDS = new Set(["and", "or"])

const SafeWordSchema = Schema.String.check(
  Schema.isPattern(/^[a-z][a-z0-9_-]{0,12}$/u),
  Schema.makeFilter((value) => !RESERVED_BOOLEAN_KEYWORDS.has(value)),
)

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
    assert.deepStrictEqual(syntaxDiagnostics(quoted), [])
    assert.strictEqual(syntaxTokens(quoted).length, 1)
    assert.include(syntaxTokens(quoted)[0], {
      kind: "filter",
      key: "environment",
      value: 'prod "west"',
      negated: false,
    })

    const negated = parseIssueSearchSyntax("!level:error")
    assert.deepStrictEqual(syntaxDiagnostics(negated), [])
    assert.include(syntaxTokens(negated)[0], {
      kind: "filter",
      key: "level",
      value: "error",
      negated: true,
    })

    assert.deepStrictEqual(syntaxDiagnostics(parseIssueSearchSyntax("-level:error")), [])
    assert.include(syntaxTokens(parseIssueSearchSyntax("hello world"))[0], {
      kind: "text",
      value: "hello world",
      quoted: false,
    })
  })

  it.each([
    ["level:", ISSUE_SEARCH_INVALID_TYPES.missingValue],
    ["level:>error", ISSUE_SEARCH_INVALID_TYPES.invalidLevelValue],
    ['level:"unclosed', ISSUE_SEARCH_INVALID_TYPES.mustBeQuoted],
    ["is:banana", ISSUE_SEARCH_INVALID_TYPES.invalidIsValue],
    ["is:[resolved]", ISSUE_SEARCH_INVALID_TYPES.inListForIs],
    ["priority:urgent", ISSUE_SEARCH_INVALID_TYPES.invalidPriorityValue],
    ["status:banana", ISSUE_SEARCH_INVALID_TYPES.invalidStatusValue],
    ["level:[error,]", ISSUE_SEARCH_INVALID_TYPES.emptyListValue],
    ["times_seen:>1t", ISSUE_SEARCH_INVALID_TYPES.invalidNumber],
    ["times_seen:<hello", ISSUE_SEARCH_INVALID_TYPES.invalidNumber],
    ["first_seen:foo", ISSUE_SEARCH_INVALID_TYPES.invalidDate],
    ["has:[a,b]", ISSUE_SEARCH_INVALID_TYPES.invalidHasValue],
    ["count():>1", ISSUE_SEARCH_INVALID_TYPES.invalidKey],
    ["level:error\npriority:high", ISSUE_SEARCH_INVALID_TYPES.parseError],
  ] as const)("拒绝非法查询 %j → %s", (query, expected) => {
    assert.deepStrictEqual(diagnosticTypes(query), [expected])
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
    assert.deepStrictEqual(expressionOf("user_count:>1k"), {
      kind: "condition",
      condition: { kind: "numeric", field: "user_count", operator: ">", value: 1000 },
    })
    assert.deepStrictEqual(expressionOf("user_count:[1,2]"), {
      kind: "condition",
      condition: { kind: "numeric-in", field: "user_count", values: [1, 2], negated: false },
    })
    assert.deepStrictEqual(expressionOf("first_seen:-24h"), {
      kind: "condition",
      condition: {
        kind: "date-relative",
        field: "first_seen",
        sign: "-",
        seconds: 86400,
        negated: false,
      },
    })
    assert.deepStrictEqual(expressionOf("last_seen:>2024-01-01T00:00:00Z"), {
      kind: "condition",
      condition: {
        kind: "date-range",
        field: "last_seen",
        range: { from: { at: 1704067200000, inclusive: false } },
        negated: false,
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

  it("非法 token 使查询解析失败并保留诊断", () => {
    const result = parseIssueSearch(Option.some("level:nope priority:high"))
    assert.isTrue(Result.isFailure(result))
    if (Result.isFailure(result)) assert.strictEqual(result.failure.length, 1)
  })

  it.prop(
    "任意短字符串与结构化对抗查询在 Issue 与 Event 解析器下均诊断一致、AST 扁平化且不抛错",
    {
      input: Schema.Union([
        Schema.Struct({ kind: Schema.Literal("raw"), query: ArbitraryShortStringSchema }),
        Schema.Struct({ kind: Schema.Literal("adversarial"), fragments: AdversarialQuerySchema }),
      ]),
    },
    ({ input }) => {
      const query = input.kind === "raw" ? input.query : input.fragments.join(" ")
      assertSyntaxResultInvariants(parseIssueSearchSyntax(query))
      assertSyntaxResultInvariants(parseEventSearchSyntax(query))
      const issue = parseIssueSearch(Option.some(query))
      if (Result.isSuccess(issue)) assertFlattenedExpression(issue.success.expression)
      const event = parseEventSearch(Option.some(query))
      if (Result.isSuccess(event)) assertFlattenedExpression(event.success.expression)
    },
  )

  it.prop(
    "Event 搜索严格拒绝 Issue 专有键与自由文本，而显式 tags[key] 始终解析为 tag",
    { issueKey: IssueOnlyKeySchema, value: SafeWordSchema },
    ({ issueKey, value }) => {
      const rejectedKey = parseEventSearchSyntax(`${issueKey}:${value}`)
      assert.isTrue(
        syntaxDiagnostics(rejectedKey).some(
          (item) => item.type === ISSUE_SEARCH_INVALID_TYPES.invalidKey,
        ),
        `Event 搜索应拒绝 Issue 专有键：${issueKey}`,
      )

      const rejectedFreeText = parseEventSearchSyntax(value)
      assert.isTrue(
        syntaxDiagnostics(rejectedFreeText).some(
          (item) => item.type === ISSUE_SEARCH_INVALID_TYPES.freeText,
        ),
        `Event 搜索应拒绝自由文本：${value}`,
      )

      const explicitTag = parseEventSearch(Option.some(`tags[${issueKey}]:${value}`))
      assert.deepStrictEqual(Result.getOrThrow(explicitTag).expression, {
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
    { operator: ComparisonOperatorSchema },
    ({ operator }) => {
      const normalized = effectiveSearchOperator(operator, false)
      const negatedOnce = effectiveSearchOperator(operator, true)
      const negatedTwice = effectiveSearchOperator(negatedOnce, true)
      assert.notStrictEqual(negatedOnce, normalized)
      assert.strictEqual(negatedTwice, normalized)
    },
  )

  it.prop(
    "specificDateRange 与 comparisonDateRange 对合法日期保持精确边界并拒绝非法日历日期",
    { date: ValidCalendarDateSchema, operator: ComparisonOperatorSchema },
    ({ date: { year, month, day }, operator }) => {
      const dateStr = `${year}-${pad2(month)}-${pad2(day)}`
      const dayRange = specificDateRange(dateStr)
      assert.isNotNull(dayRange)
      assert.isDefined(dayRange.from)
      assert.isDefined(dayRange.to)
      assert.isTrue(dayRange.from.inclusive)
      assert.isFalse(dayRange.to.inclusive)
      assert.strictEqual(dayRange.to.at - dayRange.from.at, 86_400_000)

      const isoStr = `${dateStr}T12:30:00Z`
      const at = Date.parse(isoStr)
      const pointRange = specificDateRange(isoStr)
      assert.isNotNull(pointRange)
      assert.isDefined(pointRange.from)
      assert.isDefined(pointRange.to)
      assert.isTrue(pointRange.from.inclusive)
      assert.isFalse(pointRange.to.inclusive)
      assert.strictEqual(pointRange.to.at - pointRange.from.at, 11 * 60_000)

      const compared = comparisonDateRange(operator, isoStr)
      switch (operator === "" ? "=" : operator) {
        case "=":
          assert.deepStrictEqual(compared, {
            from: { at, inclusive: true },
            to: { at, inclusive: true },
          })
          break
        case "!=":
          assert.deepStrictEqual(compared, { notEqual: at })
          break
        case ">":
          assert.deepStrictEqual(compared, { from: { at, inclusive: false } })
          break
        case ">=":
          assert.deepStrictEqual(compared, { from: { at, inclusive: true } })
          break
        case "<":
          assert.deepStrictEqual(compared, { to: { at, inclusive: false } })
          break
        case "<=":
          assert.deepStrictEqual(compared, { to: { at, inclusive: true } })
          break
      }

      assert.isNull(specificDateRange(`${year}-13-01`))
      assert.isNull(specificDateRange(`${year}-${pad2(month)}-32`))
    },
  )

  it("specificDateRange 拒绝非闰年 2 月 29 日", () => {
    assert.isNull(specificDateRange("2023-02-29"))
  })
})
