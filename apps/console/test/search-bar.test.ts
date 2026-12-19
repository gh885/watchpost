import { describe, expect, it } from "vite-plus/test"

import { parseIssueSearchTokens } from "#/domains/issues/search-query.ts"
import { committableDraftTokens } from "@/components/search/query.ts"
import {
  INITIAL_SEARCH_BAR_STATE,
  searchBarReducer,
  type SearchBarAction,
  type SearchBarState,
} from "@/components/search/state.ts"

const run = (actions: readonly SearchBarAction[], initial = INITIAL_SEARCH_BAR_STATE) =>
  actions.reduce<SearchBarState>(searchBarReducer, initial)

describe("SearchBar 交互状态不变量", () => {
  it("空输入聚焦进入 browsing 且 activeIndex 为 -1，输入草稿进入 suggesting，Escape 折叠后点击重开", () => {
    let state = INITIAL_SEARCH_BAR_STATE
    expect(state.mode).toEqual({ kind: "idle" })

    state = searchBarReducer(state, { type: "FOCUS_INPUT" })
    expect(state.mode).toEqual({ kind: "browsing", activeIndex: -1 })

    state = searchBarReducer(state, { type: "ARROW_DOWN", count: 3 })
    expect(state.mode).toEqual({ kind: "browsing", activeIndex: 0 })
    state = searchBarReducer(state, { type: "ARROW_UP", count: 3 })
    expect(state.mode).toEqual({ kind: "browsing", activeIndex: 2 })

    state = searchBarReducer(state, { type: "CHANGE_DRAFT", value: "is:" })
    expect(state.mode).toEqual({ kind: "suggesting", activeIndex: 0 })

    state = searchBarReducer(state, { type: "ESCAPE" })
    expect(state.mode).toEqual({ kind: "dismissed" })

    state = searchBarReducer(state, { type: "CLICK_INPUT" })
    expect(state.mode).toEqual({ kind: "suggesting", activeIndex: 0 })

    state = searchBarReducer(state, { type: "CHANGE_DRAFT", value: "" })
    expect(state.mode).toEqual({ kind: "browsing", activeIndex: -1 })
  })

  it("行内编辑 token 与操作符弹窗由判别联合严格互斥，退出编辑清空草稿", () => {
    let state = run([{ type: "BEGIN_EDIT_TOKEN", index: 1, value: "prod" }])
    expect(state.mode).toEqual({ kind: "editingToken", index: 1, activeIndex: 0 })
    expect(state.draft).toBe("prod")

    state = searchBarReducer(state, { type: "OPEN_OPERATOR", index: 0 })
    expect(state.mode).toEqual({ kind: "operator", index: 0 })

    state = searchBarReducer(state, { type: "CLOSE_OPERATOR" })
    expect(state.mode).toEqual({ kind: "idle" })

    state = run(
      [
        { type: "BEGIN_EDIT_TOKEN", index: 1, value: "prod" },
        { type: "CHANGE_DRAFT", value: "staging" },
        { type: "FINISH_EDIT_TOKEN" },
      ],
      state,
    )
    expect(state.mode).toEqual({ kind: "idle" })
    expect(state.draft).toBe("")
  })

  it("选择 key 建议保留否定前缀，空白草稿不可提交且失焦保留，有效草稿提交后清空", () => {
    let state = run([
      { type: "FOCUS_INPUT" },
      { type: "CHANGE_DRAFT", value: "   " },
      {
        type: "BLUR",
        clearDraft: committableDraftTokens("   ", parseIssueSearchTokens).length > 0,
      },
    ])
    expect(state.mode).toEqual({ kind: "idle" })
    expect(state.draft).toBe("   ")

    state = run(
      [
        { type: "FOCUS_INPUT" },
        { type: "CHANGE_DRAFT", value: "!env" },
        { type: "APPLY_KEY_SUGGESTION", key: "environment" },
      ],
      state,
    )
    expect(state.draft).toBe("!environment:")
    expect(state.mode).toEqual({ kind: "suggesting", activeIndex: 0 })

    state = run(
      [
        { type: "CHANGE_DRAFT", value: "!environment:prod" },
        {
          type: "BLUR",
          clearDraft:
            committableDraftTokens("!environment:prod", parseIssueSearchTokens).length > 0,
        },
      ],
      state,
    )
    expect(state.mode).toEqual({ kind: "idle" })
    expect(state.draft).toBe("")
  })
})
