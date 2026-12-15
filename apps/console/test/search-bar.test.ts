import { describe, expect, it } from "vite-plus/test"
import { SimulatedClock, createActor } from "xstate"

import { searchBarMachine, type SearchSuggestion } from "@/components/search/search-bar.machine.ts"

const flushMicrotasks = async () => {
  await Promise.resolve()
  await Promise.resolve()
}

describe("SearchBar 状态机不变量", () => {
  it("空输入聚焦进入 browsing 且 activeIndex 重置为 -1，输入草稿进入 suggesting，Escape 折叠后点击重开", () => {
    const actor = createActor(searchBarMachine, { input: { initialTab: "all" } }).start()

    expect(actor.getSnapshot().matches({ interaction: "idle" })).toBe(true)

    actor.send({ type: "FOCUS_INPUT" })
    expect(actor.getSnapshot().matches({ interaction: { focused: "browsing" } })).toBe(true)
    expect(actor.getSnapshot().context.activeIndex).toBe(-1)

    actor.send({ type: "ARROW_DOWN", count: 3 })
    expect(actor.getSnapshot().context.activeIndex).toBe(0)
    actor.send({ type: "ARROW_UP", count: 3 })
    expect(actor.getSnapshot().context.activeIndex).toBe(2)

    actor.send({ type: "CHANGE_DRAFT", value: "is:" })
    expect(actor.getSnapshot().matches({ interaction: { focused: "suggesting" } })).toBe(true)
    expect(actor.getSnapshot().context.activeIndex).toBe(0)

    actor.send({ type: "ESCAPE" })
    expect(actor.getSnapshot().matches({ interaction: { focused: "dismissed" } })).toBe(true)

    actor.send({ type: "CLICK_INPUT" })
    expect(actor.getSnapshot().matches({ interaction: { focused: "suggesting" } })).toBe(true)

    actor.send({ type: "CHANGE_DRAFT", value: "" })
    expect(actor.getSnapshot().matches({ interaction: { focused: "browsing" } })).toBe(true)
    expect(actor.getSnapshot().context.activeIndex).toBe(-1)

    actor.stop()
  })

  it("行内编辑 token 与操作符弹窗严格互斥，退出编辑清空 editingIndex 与 draft", () => {
    const calls: string[] = []
    const actor = createActor(
      searchBarMachine.provide({
        actions: {
          onCommitEditingToken: ({ context }) => {
            calls.push(`commit:${String(context.editingIndex)}:${context.draft}`)
          },
          onSetOperator: ({ event }) => {
            if (event.type === "SET_OPERATOR") {
              calls.push(`op:${String(event.index)}:${String(event.negated)}`)
            }
          },
        },
      }),
      { input: { initialTab: "all" } },
    ).start()

    actor.send({ type: "BEGIN_EDIT_TOKEN", index: 1, value: "prod" })
    expect(actor.getSnapshot().matches({ interaction: { focused: "editingToken" } })).toBe(true)
    expect(actor.getSnapshot().context.editingIndex).toBe(1)
    expect(actor.getSnapshot().context.operatorIndex).toBeNull()

    actor.send({ type: "OPEN_OPERATOR", index: 0 })
    expect(actor.getSnapshot().matches({ interaction: "operator" })).toBe(true)
    expect(actor.getSnapshot().context.operatorIndex).toBe(0)
    expect(actor.getSnapshot().context.editingIndex).toBeNull()

    actor.send({ type: "SET_OPERATOR", index: 0, negated: true })
    expect(actor.getSnapshot().matches({ interaction: "idle" })).toBe(true)
    expect(actor.getSnapshot().context.operatorIndex).toBeNull()

    actor.send({ type: "BEGIN_EDIT_TOKEN", index: 1, value: "prod" })
    actor.send({ type: "CHANGE_DRAFT", value: "staging" })
    actor.send({ type: "COMMIT_DRAFT" })
    expect(actor.getSnapshot().matches({ interaction: "idle" })).toBe(true)
    expect(actor.getSnapshot().context.editingIndex).toBeNull()
    expect(actor.getSnapshot().context.draft).toBe("")

    expect(calls).toEqual(["op:0:true", "commit:1:staging"])
    actor.stop()
  })

  it("选择 key 建议保留否定前缀，空白草稿失焦不提交，有效草稿失焦提交并清空", () => {
    const committed: string[] = []
    const actor = createActor(
      searchBarMachine.provide({
        actions: {
          onCommitDraft: ({ context }) => {
            committed.push(context.draft)
          },
        },
      }),
      { input: { initialTab: "all" } },
    ).start()

    actor.send({ type: "FOCUS_INPUT" })
    actor.send({ type: "CHANGE_DRAFT", value: "   " })
    actor.send({ type: "BLUR" })
    expect(actor.getSnapshot().matches({ interaction: "idle" })).toBe(true)
    expect(committed).toEqual([])
    expect(actor.getSnapshot().context.draft).toBe("   ")

    actor.send({ type: "FOCUS_INPUT" })
    actor.send({ type: "CHANGE_DRAFT", value: "-env" })
    const keySuggestion: SearchSuggestion = {
      kind: "key",
      filterKey: { key: "environment" },
    }
    actor.send({ type: "SELECT_SUGGESTION", suggestion: keySuggestion })
    expect(actor.getSnapshot().context.draft).toBe("-environment:")
    expect(actor.getSnapshot().matches({ interaction: { focused: "suggesting" } })).toBe(true)

    actor.send({ type: "CHANGE_DRAFT", value: "-environment:prod" })
    actor.send({ type: "BLUR" })
    expect(committed).toEqual(["-environment:prod"])
    expect(actor.getSnapshot().context.draft).toBe("")
    actor.stop()
  })

  it("异步联想遵循 200ms 防抖、过期请求丢弃与缓存命中立即返回", async () => {
    const clock = new SimulatedClock()
    const resolvers = new Map<string, (values: { value: string }[]) => void>()
    const signals = new Map<string, AbortSignal>()
    const fetched: string[] = []

    const getValues = (search: string, signal?: AbortSignal) => {
      if (signal !== undefined) signals.set(search, signal)
      return new Promise<{ value: string }[]>((resolve) => {
        fetched.push(search)
        resolvers.set(search, resolve)
      })
    }

    const actor = createActor(searchBarMachine, {
      input: { initialTab: "all" },
      clock,
    }).start()

    actor.send({
      type: "SYNC_ASYNC_QUERY",
      query: { contextKey: "environment:p", valuePart: "p", getValues },
    })
    expect(actor.getSnapshot().matches({ asyncLookup: "debouncing" })).toBe(true)

    clock.increment(150)
    expect(fetched).toEqual([])

    actor.send({
      type: "SYNC_ASYNC_QUERY",
      query: { contextKey: "environment:pr", valuePart: "pr", getValues },
    })
    clock.increment(150)
    expect(fetched).toEqual([])

    clock.increment(50)
    expect(fetched).toEqual(["pr"])
    expect(actor.getSnapshot().matches({ asyncLookup: "loading" })).toBe(true)

    actor.send({
      type: "SYNC_ASYNC_QUERY",
      query: { contextKey: "environment:prod", valuePart: "prod", getValues },
    })
    expect(actor.getSnapshot().matches({ asyncLookup: "debouncing" })).toBe(true)
    expect(signals.get("pr")?.aborted).toBe(true)

    resolvers.get("pr")?.([{ value: "stale" }])
    await flushMicrotasks()
    expect(actor.getSnapshot().context.asyncResult).toBeNull()

    clock.increment(200)
    expect(fetched).toEqual(["pr", "prod"])
    resolvers.get("prod")?.([{ value: "prod" }])
    await flushMicrotasks()

    expect(actor.getSnapshot().matches({ asyncLookup: "ready" })).toBe(true)
    expect(actor.getSnapshot().context.asyncResult).toEqual({
      contextKey: "environment:prod",
      values: [{ value: "prod" }],
    })

    actor.send({ type: "SYNC_ASYNC_QUERY", query: null })
    expect(actor.getSnapshot().matches({ asyncLookup: "idle" })).toBe(true)

    actor.send({
      type: "SYNC_ASYNC_QUERY",
      query: { contextKey: "environment:prod", valuePart: "prod", getValues },
    })
    expect(actor.getSnapshot().matches({ asyncLookup: "ready" })).toBe(true)
    expect(fetched).toEqual(["pr", "prod"])

    actor.stop()
  })
})
