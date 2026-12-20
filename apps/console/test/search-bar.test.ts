import { describe, expect, it } from "vite-plus/test"
import { initialTransition, transition } from "xstate"

import { parseIssueSearchTokens } from "#/domains/issues/search/query.ts"
import { committableDraftTokens } from "@/components/search/query.ts"
import {
  initialSearchBarSnapshot,
  searchBarMachine,
  transitionSearchBar,
  type SearchBarEvent,
  type SearchBarSnapshot,
} from "@/components/search/state.ts"

const run = (events: readonly SearchBarEvent[], initial = initialSearchBarSnapshot()) =>
  events.reduce<SearchBarSnapshot>(transitionSearchBar, initial)

describe("SearchBar 交互状态不变量", () => {
  it("空输入聚焦进入 browsing 且 activeIndex 为 -1，输入草稿进入 suggesting，Escape 折叠后点击重开", () => {
    let snapshot = initialTransition(searchBarMachine)[0]
    expect(snapshot.value).toBe("idle")

    snapshot = transition(searchBarMachine, snapshot, { type: "FOCUS_INPUT" })[0]
    expect(snapshot.value).toBe("browsing")
    expect(snapshot.context.activeIndex).toBe(-1)

    snapshot = transitionSearchBar(snapshot, { type: "ARROW_DOWN", count: 3 })
    expect(snapshot.value).toBe("browsing")
    expect(snapshot.context.activeIndex).toBe(0)
    snapshot = transitionSearchBar(snapshot, { type: "ARROW_UP", count: 3 })
    expect(snapshot.value).toBe("browsing")
    expect(snapshot.context.activeIndex).toBe(2)

    snapshot = transitionSearchBar(snapshot, { type: "CHANGE_DRAFT", value: "is:" })
    expect(snapshot.value).toBe("suggesting")
    expect(snapshot.context.activeIndex).toBe(0)

    snapshot = transitionSearchBar(snapshot, { type: "ESCAPE" })
    expect(snapshot.value).toBe("dismissed")

    snapshot = transitionSearchBar(snapshot, { type: "CLICK_INPUT" })
    expect(snapshot.value).toBe("suggesting")
    expect(snapshot.context.activeIndex).toBe(0)

    snapshot = transitionSearchBar(snapshot, { type: "CHANGE_DRAFT", value: "" })
    expect(snapshot.value).toBe("browsing")
    expect(snapshot.context.activeIndex).toBe(-1)
  })

  it("行内编辑 token 与操作符弹窗由状态机互斥，退出编辑清空草稿", () => {
    let snapshot = run([{ type: "BEGIN_EDIT_TOKEN", index: 1, value: "prod" }])
    expect(snapshot.value).toBe("editingToken")
    expect(snapshot.context.tokenIndex).toBe(1)
    expect(snapshot.context.activeIndex).toBe(0)
    expect(snapshot.context.draft).toBe("prod")

    snapshot = transitionSearchBar(snapshot, { type: "OPEN_OPERATOR", index: 0 })
    expect(snapshot.value).toBe("operator")
    expect(snapshot.context.tokenIndex).toBe(0)

    snapshot = transitionSearchBar(snapshot, { type: "CLOSE_OPERATOR" })
    expect(snapshot.value).toBe("idle")

    snapshot = run(
      [
        { type: "BEGIN_EDIT_TOKEN", index: 1, value: "prod" },
        { type: "CHANGE_DRAFT", value: "staging" },
        { type: "FINISH_EDIT_TOKEN" },
      ],
      snapshot,
    )
    expect(snapshot.value).toBe("idle")
    expect(snapshot.context.draft).toBe("")
  })

  it("选择 key 建议保留否定前缀，空白草稿不可提交且失焦保留，有效草稿提交后清空", () => {
    let snapshot = run([
      { type: "FOCUS_INPUT" },
      { type: "CHANGE_DRAFT", value: "   " },
      {
        type: "BLUR",
        clearDraft: committableDraftTokens("   ", parseIssueSearchTokens).length > 0,
      },
    ])
    expect(snapshot.value).toBe("idle")
    expect(snapshot.context.draft).toBe("   ")

    snapshot = run(
      [
        { type: "FOCUS_INPUT" },
        { type: "CHANGE_DRAFT", value: "!env" },
        { type: "APPLY_KEY_SUGGESTION", key: "environment" },
      ],
      snapshot,
    )
    expect(snapshot.context.draft).toBe("!environment:")
    expect(snapshot.value).toBe("suggesting")
    expect(snapshot.context.activeIndex).toBe(0)

    snapshot = run(
      [
        { type: "CHANGE_DRAFT", value: "!environment:prod" },
        {
          type: "BLUR",
          clearDraft:
            committableDraftTokens("!environment:prod", parseIssueSearchTokens).length > 0,
        },
      ],
      snapshot,
    )
    expect(snapshot.value).toBe("idle")
    expect(snapshot.context.draft).toBe("")
  })
})
