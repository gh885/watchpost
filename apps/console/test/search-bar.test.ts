import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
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

const VALID_STATES = new Set([
  "idle",
  "browsing",
  "suggesting",
  "editingToken",
  "operator",
  "dismissed",
])

const FOCUSED_STATES = new Set(["browsing", "suggesting", "editingToken", "dismissed"])

const TabIdSchema = Schema.Literals(["recent", "all", "section-0", "section-1"])
const DraftValueSchema = Schema.Literals(["", "is:", "!env", "   ", "level:error", "timeout"])
const FilterKeySchema = Schema.Literals(["is", "level", "environment", "priority"])
const CountSchema = Schema.Int.check(Schema.isBetween({ minimum: -2, maximum: 12 }))
const IndexSchema = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 10 }))

const SearchBarEventSchema: Schema.Schema<SearchBarEvent> = Schema.Union([
  Schema.Struct({ type: Schema.Literal("FOCUS_INPUT") }),
  Schema.Struct({ type: Schema.Literal("CLICK_INPUT") }),
  Schema.Struct({ type: Schema.Literal("BLUR"), clearDraft: Schema.Boolean }),
  Schema.Struct({ type: Schema.Literal("CHANGE_DRAFT"), value: DraftValueSchema }),
  Schema.Struct({ type: Schema.Literal("ARROW_DOWN"), count: CountSchema }),
  Schema.Struct({ type: Schema.Literal("ARROW_UP"), count: CountSchema }),
  Schema.Struct({ type: Schema.Literal("HOVER_ITEM"), index: IndexSchema }),
  Schema.Struct({ type: Schema.Literal("LEAVE_LIST") }),
  Schema.Struct({ type: Schema.Literal("ESCAPE") }),
  Schema.Struct({ type: Schema.Literal("APPLY_KEY_SUGGESTION"), key: FilterKeySchema }),
  Schema.Struct({
    type: Schema.Literal("PICK_PREVIEW_TOKEN"),
    key: FilterKeySchema,
    negated: Schema.Boolean,
  }),
  Schema.Struct({ type: Schema.Literal("FINISH_DRAFT") }),
  Schema.Struct({
    type: Schema.Literal("BEGIN_EDIT_TOKEN"),
    index: IndexSchema,
    value: DraftValueSchema,
  }),
  Schema.Struct({ type: Schema.Literal("EDIT_TEXT_TOKEN"), value: DraftValueSchema }),
  Schema.Struct({ type: Schema.Literal("FINISH_EDIT_TOKEN") }),
  Schema.Struct({ type: Schema.Literal("OPEN_OPERATOR"), index: IndexSchema }),
  Schema.Struct({ type: Schema.Literal("CLOSE_OPERATOR") }),
  Schema.Struct({ type: Schema.Literal("SELECT_TAB"), tab: TabIdSchema }),
  Schema.Struct({
    type: Schema.Literal("MOVE_TAB"),
    direction: Schema.Literals([-1, 1]),
    tabIds: Schema.Array(TabIdSchema).check(Schema.isMaxLength(4)),
    activeTab: TabIdSchema,
  }),
  Schema.Struct({ type: Schema.Literal("CLEAR_ALL") }),
])

describe("SearchBar 交互状态不变量", () => {
  it.prop(
    "任意随机事件序列下状态机永不抛错、状态与聚焦标记一致、索引与草稿满足转移后不变量",
    [Schema.Array(SearchBarEventSchema).check(Schema.isMaxLength(40))],
    ([events]) => {
      let current = initialSearchBarSnapshot()
      for (const event of events) {
        const previous = current
        current = transitionSearchBar(previous, event)
        const stateName = current.value

        assert.isTrue(VALID_STATES.has(stateName), `非法状态：${stateName}`)
        assert.strictEqual(current.hasTag("focused"), FOCUSED_STATES.has(stateName))
        assert.isTrue(Number.isInteger(current.context.activeIndex))
        assert.isFalse(Number.isNaN(current.context.activeIndex))

        if (event.type === "ARROW_DOWN" || event.type === "ARROW_UP") {
          const handlesArrow =
            previous.value === "browsing" ||
            previous.value === "suggesting" ||
            previous.value === "editingToken"
          if (handlesArrow && event.count <= 0) {
            assert.strictEqual(current.context.activeIndex, previous.context.activeIndex)
          } else if (
            handlesArrow &&
            event.count > 0 &&
            previous.context.activeIndex >= -1 &&
            previous.context.activeIndex < event.count
          ) {
            assert.isAtLeast(current.context.activeIndex, 0)
            assert.isBelow(current.context.activeIndex, event.count)
          }
        }

        if (event.type === "MOVE_TAB" && event.tabIds.length > 0) {
          assert.isTrue(
            current.context.tab !== null && event.tabIds.includes(current.context.tab),
            "非空 tabIds 旋转后 tab 必须落在 tabIds 内",
          )
        }

        if (
          event.type === "FINISH_DRAFT" ||
          event.type === "FINISH_EDIT_TOKEN" ||
          event.type === "CLEAR_ALL"
        ) {
          assert.strictEqual(current.context.draft, "")
        }

        if (event.type === "BEGIN_EDIT_TOKEN") {
          assert.strictEqual(current.value, "editingToken")
          assert.strictEqual(current.context.tokenIndex, event.index)
          assert.strictEqual(current.context.draft, event.value)
        }

        if (event.type === "OPEN_OPERATOR") {
          assert.strictEqual(current.value, "operator")
          assert.strictEqual(current.context.tokenIndex, event.index)
        }
      }
    },
  )

  it("空输入聚焦进入 browsing 且 activeIndex 为 -1，输入草稿进入 suggesting，Escape 折叠后点击重开", () => {
    let snapshot = initialTransition(searchBarMachine)[0]
    assert.strictEqual(snapshot.value, "idle")

    snapshot = transition(searchBarMachine, snapshot, { type: "FOCUS_INPUT" })[0]
    assert.strictEqual(snapshot.value, "browsing")
    assert.strictEqual(snapshot.context.activeIndex, -1)

    snapshot = transitionSearchBar(snapshot, { type: "ARROW_DOWN", count: 3 })
    assert.strictEqual(snapshot.value, "browsing")
    assert.strictEqual(snapshot.context.activeIndex, 0)
    snapshot = transitionSearchBar(snapshot, { type: "ARROW_UP", count: 3 })
    assert.strictEqual(snapshot.value, "browsing")
    assert.strictEqual(snapshot.context.activeIndex, 2)

    snapshot = transitionSearchBar(snapshot, { type: "CHANGE_DRAFT", value: "is:" })
    assert.strictEqual(snapshot.value, "suggesting")
    assert.strictEqual(snapshot.context.activeIndex, 0)

    snapshot = transitionSearchBar(snapshot, { type: "ESCAPE" })
    assert.strictEqual(snapshot.value, "dismissed")

    snapshot = transitionSearchBar(snapshot, { type: "CLICK_INPUT" })
    assert.strictEqual(snapshot.value, "suggesting")
    assert.strictEqual(snapshot.context.activeIndex, 0)

    snapshot = transitionSearchBar(snapshot, { type: "CHANGE_DRAFT", value: "" })
    assert.strictEqual(snapshot.value, "browsing")
    assert.strictEqual(snapshot.context.activeIndex, -1)
  })

  it("行内编辑 token 与操作符弹窗由状态机互斥，退出编辑清空草稿", () => {
    let snapshot = run([{ type: "BEGIN_EDIT_TOKEN", index: 1, value: "prod" }])
    assert.strictEqual(snapshot.value, "editingToken")
    assert.strictEqual(snapshot.context.tokenIndex, 1)
    assert.strictEqual(snapshot.context.activeIndex, 0)
    assert.strictEqual(snapshot.context.draft, "prod")

    snapshot = transitionSearchBar(snapshot, { type: "OPEN_OPERATOR", index: 0 })
    assert.strictEqual(snapshot.value, "operator")
    assert.strictEqual(snapshot.context.tokenIndex, 0)

    snapshot = transitionSearchBar(snapshot, { type: "CLOSE_OPERATOR" })
    assert.strictEqual(snapshot.value, "idle")

    snapshot = run(
      [
        { type: "BEGIN_EDIT_TOKEN", index: 1, value: "prod" },
        { type: "CHANGE_DRAFT", value: "staging" },
        { type: "FINISH_EDIT_TOKEN" },
      ],
      snapshot,
    )
    assert.strictEqual(snapshot.value, "idle")
    assert.strictEqual(snapshot.context.draft, "")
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
    assert.strictEqual(snapshot.value, "idle")
    assert.strictEqual(snapshot.context.draft, "   ")

    snapshot = run(
      [
        { type: "FOCUS_INPUT" },
        { type: "CHANGE_DRAFT", value: "!env" },
        { type: "APPLY_KEY_SUGGESTION", key: "environment" },
      ],
      snapshot,
    )
    assert.strictEqual(snapshot.context.draft, "!environment:")
    assert.strictEqual(snapshot.value, "suggesting")
    assert.strictEqual(snapshot.context.activeIndex, 0)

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
    assert.strictEqual(snapshot.value, "idle")
    assert.strictEqual(snapshot.context.draft, "")
  })
})
