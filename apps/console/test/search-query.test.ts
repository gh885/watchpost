import { assert, describe, it } from "@effect/vitest"
import { Schema, type Types } from "effect"

import { parseEventSearchTokens, parseIssueSearchTokens } from "#/domains/issues/search/query.ts"
import {
  committableDraftTokens,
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
    const filter: Types.Mutable<SearchToken> = {
      type: "filter",
      key: token.key,
      value: token.value,
      negated: token.negated,
    }
    if (token.operator !== undefined) filter.operator = token.operator
    if (token.invalid !== undefined) filter.invalid = token.invalid
    return filter
  }
  return token.invalid === undefined
    ? { type: token.type, value: token.value }
    : { type: token.type, value: token.value, invalid: token.invalid }
}

const assertUniqueTokenKeys = (tokens: readonly SearchToken[]) => {
  const keys = tokenKeysOf(tokens)
  assert.strictEqual(keys.length, tokens.length)
  assert.strictEqual(new Set(keys).size, keys.length, "tokenKeysOf 生成的 key 必须唯一")
}

describe("SearchBar 查询分词与序列化", () => {
  it.prop(
    "合法 filter 与 text token 列表经 serializeSearchQuery 后再 parseIssueSearchTokens 严格往返一致",
    { tokens: Schema.Array(RoundtripTokenSchema).check(Schema.isMaxLength(8)) },
    ({ tokens }) => {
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
    {
      fragments: Schema.Array(QueryFragmentSchema).check(
        Schema.isMinLength(1),
        Schema.isMaxLength(8),
      ),
    },
    ({ fragments }) => {
      const query = fragments.join(" ")
      const once = parseIssueSearchTokens(query)
      assertUniqueTokenKeys(once)

      if (once.every((token) => token.invalid === undefined)) {
        const serialized = serializeSearchQuery(once)
        assert.deepStrictEqual(
          parseIssueSearchTokens(serialized),
          once,
          `二次解析应幂等：${serialized}`,
        )
      }
    },
  )

  it.prop(
    "任意字符串对 Issue 与 Event token 解析器永不抛错且 tokenKeysOf 恒唯一",
    { query: ArbitraryShortQuerySchema },
    ({ query }) => {
      assertUniqueTokenKeys(parseIssueSearchTokens(query))
      assertUniqueTokenKeys(parseEventSearchTokens(query))
    },
  )

  it.each<{
    readonly name: string
    readonly query: string
    readonly tokens: readonly SearchToken[]
    readonly serialized: string
  }>([
    {
      name: "未加引号多词拆成独立词项",
      query: "checkout timeout",
      tokens: [
        { type: "text", value: "checkout" },
        { type: "text", value: "timeout" },
      ],
      serialized: "checkout timeout",
    },
    {
      name: "自由词与引号短语混合保留边界",
      query: 'foo "bar baz" qux',
      tokens: [
        { type: "text", value: "foo" },
        { type: "text", value: "bar baz" },
        { type: "text", value: "qux" },
      ],
      serialized: 'foo "bar baz" qux',
    },
    {
      name: "筛选项值中的空格与转义引号保留格式",
      query: 'environment:"prod \\"west\\""',
      tokens: [{ type: "filter", key: "environment", value: 'prod "west"', negated: false }],
      serialized: 'environment:"prod \\"west\\""',
    },
    {
      name: "形似筛选项的文本加引号序列化",
      query: '"is:new"',
      tokens: [{ type: "text", value: "is:new" }],
      serialized: '"is:new"',
    },
    {
      name: "否定前缀与相对时间筛选项",
      query: "!level:error first_seen:-24h",
      tokens: [
        { type: "filter", key: "level", value: "error", negated: true },
        { type: "filter", key: "first_seen", value: "-24h", negated: false },
      ],
      serialized: "!level:error first_seen:-24h",
    },
  ])("分词与规范化序列化：%s", ({ query, tokens, serialized }) => {
    const parsed = parseIssueSearchTokens(query)
    assert.deepStrictEqual(parsed, tokens)
    assert.strictEqual(serializeSearchQuery(parsed), serialized)
  })

  it("保留似筛选项或关键字的自由文本引号", () => {
    assert.strictEqual(serializeSearchToken({ type: "text", value: "foo:bar" }), '"foo:bar"')
    assert.strictEqual(serializeSearchToken({ type: "text", value: "AND" }), '"AND"')
  })

  it("空文本被忽略，无效值与语法错误映射为带 invalid 标记的 token", () => {
    const tokens = parseIssueSearchTokens('  level:"" ""   checkout   timeout  ')
    assert.strictEqual(tokens.length, 3)
    const [first, second, third] = tokens
    assert.isDefined(first)
    assert.strictEqual(first.type, "filter")
    if (first.type === "filter") {
      assert.strictEqual(first.key, "level")
      assert.strictEqual(first.value, "")
      assert.strictEqual(first.negated, false)
      assert.strictEqual(first.invalid?.type, "invalid-level-value")
      assert.deepStrictEqual(first.invalid?.expected, [
        "debug",
        "error",
        "fatal",
        "info",
        "warning",
      ])
    }
    assert.deepStrictEqual(
      [second, third],
      [
        { type: "text", value: "checkout" },
        { type: "text", value: "timeout" },
      ],
    )
    assert.strictEqual(serializeSearchQuery(tokens), 'level:"" checkout timeout')

    const syntaxErrorTokens = parseIssueSearchTokens("level:error\npriority:high")
    assert.strictEqual(syntaxErrorTokens[0]?.type, "raw")
    assert.strictEqual(syntaxErrorTokens[0]?.invalid?.type, "parse-error")
  })

  it("committableDraftTokens 忽略空白草稿并解析有效草稿", () => {
    assert.deepStrictEqual(committableDraftTokens("   ", parseIssueSearchTokens), [])
    assert.deepStrictEqual(committableDraftTokens("!environment:prod", parseIssueSearchTokens), [
      { type: "filter", key: "environment", value: "prod", negated: true },
    ])
  })
})
