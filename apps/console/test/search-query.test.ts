import { describe, expect, it } from "vite-plus/test"

import {
  parseSearchQuery,
  serializeSearchQuery,
  serializeSearchToken,
} from "@/components/search/query.ts"

describe("SearchBar 查询分词与序列化", () => {
  it("未加引号的多词自由文本拆成独立词项，序列化后保持为空格分隔的多个词", () => {
    const tokens = parseSearchQuery("checkout timeout")
    expect(tokens).toEqual([
      { type: "text", value: "checkout" },
      { type: "text", value: "timeout" },
    ])
    expect(serializeSearchQuery(tokens)).toBe("checkout timeout")
    expect(parseSearchQuery(serializeSearchQuery(tokens))).toEqual(tokens)
  })

  it("引号短语保持单个词项，序列化后保留引号", () => {
    const tokens = parseSearchQuery('is:unresolved "checkout timeout"')
    expect(tokens).toEqual([
      { type: "filter", key: "is", value: "unresolved", negated: false },
      { type: "text", value: "checkout timeout" },
    ])
    expect(serializeSearchQuery(tokens)).toBe('is:unresolved "checkout timeout"')
    expect(parseSearchQuery(serializeSearchQuery(tokens))).toEqual(tokens)
  })

  it("自由词与短语混合时保留各自边界", () => {
    const tokens = parseSearchQuery('foo "bar baz" qux')
    expect(tokens).toEqual([
      { type: "text", value: "foo" },
      { type: "text", value: "bar baz" },
      { type: "text", value: "qux" },
    ])
    expect(serializeSearchQuery(tokens)).toBe('foo "bar baz" qux')
    expect(parseSearchQuery(serializeSearchQuery(tokens))).toEqual(tokens)
  })

  it("筛选项值中的空格与转义引号往返不变", () => {
    const query = 'environment:"prod \\"west\\""'
    const tokens = parseSearchQuery(query)
    expect(tokens).toEqual([
      { type: "filter", key: "environment", value: 'prod "west"', negated: false },
    ])
    expect(serializeSearchQuery(tokens)).toBe(query)
    expect(parseSearchQuery(serializeSearchQuery(tokens))).toEqual(tokens)
  })

  it("看起来像筛选项的自由文本在序列化时加引号，重解析后仍为文本词项", () => {
    const tokens = parseSearchQuery('"is:new"')
    expect(tokens).toEqual([{ type: "text", value: "is:new" }])
    expect(serializeSearchQuery(tokens)).toBe('"is:new"')
    expect(parseSearchQuery(serializeSearchQuery(tokens))).toEqual(tokens)
    expect(serializeSearchToken({ type: "text", value: "foo:bar" })).toBe('"foo:bar"')
  })

  it("空文本词被忽略，空值筛选项保留并标记无效，多余空白被规范化", () => {
    const tokens = parseSearchQuery('  level:"" ""   checkout   timeout  ')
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

  it("否定使用 Sentry 的 ! 前缀，不支持的字段与值会标记无效", () => {
    expect(parseSearchQuery("!level:error")).toEqual([
      { type: "filter", key: "level", value: "error", negated: true },
    ])
    expect(
      serializeSearchToken({ type: "filter", key: "level", value: "error", negated: true }),
    ).toBe("!level:error")
    expect(parseSearchQuery("is:banana")[0]).toMatchObject({
      type: "filter",
      key: "is",
      value: "banana",
      invalid: { type: "invalid-is-value" },
    })
    expect(parseSearchQuery("foo:bar")[0]).toMatchObject({
      type: "filter",
      key: "foo",
      value: "bar",
      invalid: { type: "invalid-key" },
    })
    expect(parseSearchQuery("level:error AND priority:high")).toEqual([
      { type: "filter", key: "level", value: "error", negated: false },
      {
        type: "raw",
        value: "AND",
        invalid: {
          type: "logic-and-not-allowed",
          reason: "The AND operator is not allowed in this search",
        },
      },
      { type: "filter", key: "priority", value: "high", negated: false },
    ])
    expect(parseSearchQuery("(level:error)")[0]).toMatchObject({
      type: "raw",
      value: "(",
      invalid: { type: "parens-not-allowed" },
    })
    expect(parseSearchQuery("level:error\npriority:high")[0]).toMatchObject({
      type: "raw",
      invalid: { type: "parse-error" },
    })
  })
})
