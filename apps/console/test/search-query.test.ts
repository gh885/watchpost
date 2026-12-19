import { describe, expect, it } from "vite-plus/test"

import { parseIssueSearchTokens } from "#/domains/issues/search-query.ts"
import { serializeSearchQuery, serializeSearchToken } from "@/components/search/query.ts"

describe("SearchBar 查询分词与序列化", () => {
  it("未加引号的多词自由文本拆成独立词项，序列化后保持为空格分隔的多个词", () => {
    const tokens = parseIssueSearchTokens("checkout timeout")
    expect(tokens).toEqual([
      { type: "text", value: "checkout" },
      { type: "text", value: "timeout" },
    ])
    expect(serializeSearchQuery(tokens)).toBe("checkout timeout")
    expect(parseIssueSearchTokens(serializeSearchQuery(tokens))).toEqual(tokens)
  })

  it("引号短语保持单个词项，序列化后保留引号", () => {
    const tokens = parseIssueSearchTokens('is:unresolved "checkout timeout"')
    expect(tokens).toEqual([
      { type: "filter", key: "is", value: "unresolved", negated: false },
      { type: "text", value: "checkout timeout" },
    ])
    expect(serializeSearchQuery(tokens)).toBe('is:unresolved "checkout timeout"')
    expect(parseIssueSearchTokens(serializeSearchQuery(tokens))).toEqual(tokens)
  })

  it("自由词与短语混合时保留各自边界", () => {
    const tokens = parseIssueSearchTokens('foo "bar baz" qux')
    expect(tokens).toEqual([
      { type: "text", value: "foo" },
      { type: "text", value: "bar baz" },
      { type: "text", value: "qux" },
    ])
    expect(serializeSearchQuery(tokens)).toBe('foo "bar baz" qux')
    expect(parseIssueSearchTokens(serializeSearchQuery(tokens))).toEqual(tokens)
  })

  it("筛选项值中的空格与转义引号往返不变", () => {
    const query = 'environment:"prod \\"west\\""'
    const tokens = parseIssueSearchTokens(query)
    expect(tokens).toEqual([
      { type: "filter", key: "environment", value: 'prod "west"', negated: false },
    ])
    expect(serializeSearchQuery(tokens)).toBe(query)
    expect(parseIssueSearchTokens(serializeSearchQuery(tokens))).toEqual(tokens)
  })

  it("看起来像筛选项的自由文本在序列化时加引号，重解析后仍为文本词项", () => {
    const tokens = parseIssueSearchTokens('"is:new"')
    expect(tokens).toEqual([{ type: "text", value: "is:new" }])
    expect(serializeSearchQuery(tokens)).toBe('"is:new"')
    expect(parseIssueSearchTokens(serializeSearchQuery(tokens))).toEqual(tokens)
    expect(serializeSearchToken({ type: "text", value: "foo:bar" })).toBe('"foo:bar"')
    expect(serializeSearchToken({ type: "text", value: "AND" })).toBe('"AND"')
  })

  it("空文本词被忽略，空值筛选项保留并标记无效，多余空白被规范化", () => {
    const tokens = parseIssueSearchTokens('  level:"" ""   checkout   timeout  ')
    expect(tokens).toEqual([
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
    expect(serializeSearchQuery(tokens)).toBe('level:"" checkout timeout')
  })

  it("否定使用 Sentry 的 ! 前缀，任意标签与高级比较会保留并校验无效值", () => {
    expect(parseIssueSearchTokens("!level:error")).toEqual([
      { type: "filter", key: "level", value: "error", negated: true },
    ])
    expect(
      serializeSearchToken({ type: "filter", key: "level", value: "error", negated: true }),
    ).toBe("!level:error")
    expect(parseIssueSearchTokens("is:banana")[0]).toMatchObject({
      type: "filter",
      key: "is",
      value: "banana",
      invalid: { type: "invalid-is-value" },
    })
    expect(parseIssueSearchTokens("server:example.com")).toEqual([
      { type: "filter", key: "server", value: "example.com", negated: false },
    ])
    expect(parseIssueSearchTokens("times_seen:>1t")[0]).toMatchObject({
      type: "filter",
      key: "times_seen",
      value: ">1t",
      invalid: { type: "invalid-number" },
    })
    expect(parseIssueSearchTokens("has:[a]")[0]).toMatchObject({
      type: "filter",
      key: "has",
      value: "[a]",
      invalid: { type: "invalid-has-value" },
    })
    expect(parseIssueSearchTokens("level:error\npriority:high")[0]).toMatchObject({
      type: "raw",
      invalid: { type: "parse-error" },
    })
  })

  it("布尔运算符与括号作为合法 token 往返，值建议支持日期与数值", () => {
    const tokens = parseIssueSearchTokens("(level:error OR priority:high) times_seen:>1k")
    expect(tokens).toEqual([
      { type: "raw", value: "(" },
      { type: "filter", key: "level", value: "error", negated: false },
      { type: "raw", value: "OR" },
      { type: "filter", key: "priority", value: "high", negated: false },
      { type: "raw", value: ")" },
      { type: "filter", key: "times_seen", value: "1k", operator: ">", negated: false },
    ])
    expect(parseIssueSearchTokens(serializeSearchQuery(tokens))).toEqual(tokens)
    expect(
      serializeSearchToken({
        type: "filter",
        key: "first_seen",
        value: "-24h",
        negated: false,
      }),
    ).toBe("first_seen:-24h")
  })
})
