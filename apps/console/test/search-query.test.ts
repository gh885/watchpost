import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"

import { parseEventSearchTokens, parseIssueSearchTokens } from "#/domains/issues/search/query.ts"
import {
  serializeSearchQuery,
  serializeSearchToken,
  tokenKeysOf,
  type SearchToken,
} from "@/components/search/query.ts"

const SafeFilterKeySchema = Schema.Literals([
  "environment",
  "release",
  "server",
  "region",
  "service",
])

const SafeFilterValueSchema = Schema.Union([
  Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9._-]{1,16}$/u)),
  Schema.Literals(['prod "west"', "us east 1", "foo (bar)", "AND", "OR", "a b c"]),
])

const SafeTextWordSchema = Schema.Union([
  Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9._-]{1,14}$/u)),
  Schema.Literals(["checkout timeout", 'say "hi"', "is:new", "foo:bar", "AND", "OR", "(grouped)"]),
])

const RoundtripTokenSchema = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("filter"),
    key: SafeFilterKeySchema,
    value: SafeFilterValueSchema,
    negated: Schema.Boolean,
  }),
  Schema.Struct({
    type: Schema.Literal("filter"),
    key: Schema.Literal("level"),
    value: Schema.Literals(["debug", "info", "warning", "error", "fatal"]),
    negated: Schema.Boolean,
  }),
  Schema.Struct({
    type: Schema.Literal("filter"),
    key: Schema.Literal("is"),
    value: Schema.Literals(["unresolved", "resolved", "ignored", "assigned", "unassigned"]),
    negated: Schema.Boolean,
  }),
  Schema.Struct({
    type: Schema.Literal("filter"),
    key: Schema.Literal("times_seen"),
    value: Schema.Literals(["10", "1k", "250"]),
    operator: Schema.Literals([">", ">=", "<", "<="]),
    negated: Schema.Boolean,
  }),
  Schema.Struct({
    type: Schema.Literal("text"),
    value: SafeTextWordSchema,
  }),
])

const ArbitraryShortQuerySchema = Schema.String.check(Schema.isMaxLength(80))

const QueryFragmentSchema = Schema.Literals([
  "level:error",
  "!level:warning",
  "is:unresolved",
  "priority:high",
  "times_seen:>1k",
  'environment:"prod \\"west\\""',
  'tags[level]:"custom val"',
  "AND",
  "OR",
  "(",
  ")",
  '"checkout timeout"',
  "timeout",
  "has:release",
])

const normalizeTokenForCompare = (token: SearchToken): SearchToken => {
  if (token.type === "filter") {
    return {
      type: "filter",
      key: token.key,
      value: token.value,
      negated: token.negated,
      ...(token.operator === undefined ? {} : { operator: token.operator }),
      ...(token.invalid === undefined ? {} : { invalid: token.invalid }),
    }
  }
  return token.invalid === undefined
    ? { type: token.type, value: token.value }
    : { type: token.type, value: token.value, invalid: token.invalid }
}

describe("SearchBar 查询分词与序列化", () => {
  it.prop(
    "合法 filter 与 text token 列表经 serializeSearchQuery 后再 parseIssueSearchTokens 严格往返一致",
    [Schema.Array(RoundtripTokenSchema).check(Schema.isMaxLength(8))],
    ([tokens]) => {
      const serialized = serializeSearchQuery(tokens)
      const reparsed = parseIssueSearchTokens(serialized)
      assert.deepStrictEqual(
        reparsed.map(normalizeTokenForCompare),
        tokens.map(normalizeTokenForCompare),
        `往返不一致：${serialized}`,
      )
    },
  )

  it.prop(
    "合法布尔组合与短语查询满足 parse → serialize → parse 幂等且 tokenKeysOf 严格唯一",
    [Schema.Array(QueryFragmentSchema).check(Schema.isMinLength(1), Schema.isMaxLength(8))],
    ([fragments]) => {
      const query = fragments.join(" ")
      const once = parseIssueSearchTokens(query)
      const keys = tokenKeysOf(once)
      assert.strictEqual(keys.length, once.length)
      assert.strictEqual(new Set(keys).size, keys.length, "tokenKeysOf 生成的 key 必须唯一")

      if (once.every((token) => token.invalid === undefined)) {
        const serialized = serializeSearchQuery(once)
        const twice = parseIssueSearchTokens(serialized)
        assert.deepStrictEqual(twice, once, `二次解析应幂等：${serialized}`)
      }
    },
  )

  it.prop(
    "任意字符串对 Issue 与 Event token 解析器永不抛错且 tokenKeysOf 恒唯一",
    [ArbitraryShortQuerySchema],
    ([query]) => {
      const issueTokens = parseIssueSearchTokens(query)
      const issueKeys = tokenKeysOf(issueTokens)
      assert.strictEqual(issueKeys.length, issueTokens.length)
      assert.strictEqual(new Set(issueKeys).size, issueKeys.length)

      const eventTokens = parseEventSearchTokens(query)
      const eventKeys = tokenKeysOf(eventTokens)
      assert.strictEqual(eventKeys.length, eventTokens.length)
      assert.strictEqual(new Set(eventKeys).size, eventKeys.length)
    },
  )

  it("未加引号的多词自由文本拆成独立词项，序列化后保持为空格分隔的多个词", () => {
    const tokens = parseIssueSearchTokens("checkout timeout")
    assert.deepStrictEqual(tokens, [
      { type: "text", value: "checkout" },
      { type: "text", value: "timeout" },
    ])
    assert.strictEqual(serializeSearchQuery(tokens), "checkout timeout")
    assert.deepStrictEqual(parseIssueSearchTokens(serializeSearchQuery(tokens)), tokens)
  })

  it("引号短语保持单个词项，序列化后保留引号", () => {
    const tokens = parseIssueSearchTokens('is:unresolved "checkout timeout"')
    assert.deepStrictEqual(tokens, [
      { type: "filter", key: "is", value: "unresolved", negated: false },
      { type: "text", value: "checkout timeout" },
    ])
    assert.strictEqual(serializeSearchQuery(tokens), 'is:unresolved "checkout timeout"')
    assert.deepStrictEqual(parseIssueSearchTokens(serializeSearchQuery(tokens)), tokens)
  })

  it("自由词与短语混合时保留各自边界", () => {
    const tokens = parseIssueSearchTokens('foo "bar baz" qux')
    assert.deepStrictEqual(tokens, [
      { type: "text", value: "foo" },
      { type: "text", value: "bar baz" },
      { type: "text", value: "qux" },
    ])
    assert.strictEqual(serializeSearchQuery(tokens), 'foo "bar baz" qux')
    assert.deepStrictEqual(parseIssueSearchTokens(serializeSearchQuery(tokens)), tokens)
  })

  it("筛选项值中的空格与转义引号往返不变", () => {
    const query = 'environment:"prod \\"west\\""'
    const tokens = parseIssueSearchTokens(query)
    assert.deepStrictEqual(tokens, [
      { type: "filter", key: "environment", value: 'prod "west"', negated: false },
    ])
    assert.strictEqual(serializeSearchQuery(tokens), query)
    assert.deepStrictEqual(parseIssueSearchTokens(serializeSearchQuery(tokens)), tokens)
  })

  it("看起来像筛选项的自由文本在序列化时加引号，重解析后仍为文本词项", () => {
    const tokens = parseIssueSearchTokens('"is:new"')
    assert.deepStrictEqual(tokens, [{ type: "text", value: "is:new" }])
    assert.strictEqual(serializeSearchQuery(tokens), '"is:new"')
    assert.deepStrictEqual(parseIssueSearchTokens(serializeSearchQuery(tokens)), tokens)
    assert.strictEqual(serializeSearchToken({ type: "text", value: "foo:bar" }), '"foo:bar"')
    assert.strictEqual(serializeSearchToken({ type: "text", value: "AND" }), '"AND"')
  })

  it("空文本词被忽略，空值筛选项保留并标记无效，多余空白被规范化", () => {
    const tokens = parseIssueSearchTokens('  level:"" ""   checkout   timeout  ')
    assert.deepStrictEqual(tokens, [
      {
        type: "filter",
        key: "level",
        value: "",
        negated: false,
        invalid: {
          type: "invalid-level-value",
          reason: "Invalid level value of ''",
          expected: ["debug", "error", "fatal", "info", "warning"],
        },
      },
      { type: "text", value: "checkout" },
      { type: "text", value: "timeout" },
    ])
    assert.strictEqual(serializeSearchQuery(tokens), 'level:"" checkout timeout')
  })

  it("否定使用 Sentry 的 ! 前缀，任意标签与高级比较会保留并校验无效值", () => {
    assert.deepStrictEqual(parseIssueSearchTokens("!level:error"), [
      { type: "filter", key: "level", value: "error", negated: true },
    ])
    assert.strictEqual(
      serializeSearchToken({ type: "filter", key: "level", value: "error", negated: true }),
      "!level:error",
    )
    assert.deepStrictEqual(parseIssueSearchTokens("server:example.com"), [
      { type: "filter", key: "server", value: "example.com", negated: false },
    ])
    assert.strictEqual(parseIssueSearchTokens("is:banana")[0]?.invalid?.type, "invalid-is-value")
    assert.strictEqual(parseIssueSearchTokens("times_seen:>1t")[0]?.invalid?.type, "invalid-number")
    assert.strictEqual(parseIssueSearchTokens("has:[a]")[0]?.invalid?.type, "invalid-has-value")
    assert.strictEqual(
      parseIssueSearchTokens("level:error\npriority:high")[0]?.invalid?.type,
      "parse-error",
    )
  })

  it("布尔运算符与括号作为合法 token 往返，值建议支持日期与数值", () => {
    const tokens = parseIssueSearchTokens("(level:error OR priority:high) times_seen:>1k")
    assert.deepStrictEqual(tokens, [
      { type: "raw", value: "(" },
      { type: "filter", key: "level", value: "error", negated: false },
      { type: "raw", value: "OR" },
      { type: "filter", key: "priority", value: "high", negated: false },
      { type: "raw", value: ")" },
      { type: "filter", key: "times_seen", value: "1k", operator: ">", negated: false },
    ])
    assert.deepStrictEqual(parseIssueSearchTokens(serializeSearchQuery(tokens)), tokens)
    assert.strictEqual(
      serializeSearchToken({
        type: "filter",
        key: "first_seen",
        value: "-24h",
        negated: false,
      }),
      "first_seen:-24h",
    )
  })
})
