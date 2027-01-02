import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"

import {
  SEARCH_BAR_FOCUSED_STATES,
  initialSearchBarSnapshot,
  transitionSearchBar,
  type SearchBarEvent,
  type SearchBarSnapshot,
} from "@/components/search/state.ts"

const run = (events: readonly SearchBarEvent[]) =>
  events.reduce<SearchBarSnapshot>(transitionSearchBar, initialSearchBarSnapshot())

const FOCUSED_STATES = new Set<string>(SEARCH_BAR_FOCUSED_STATES)

const TabIdSchema = Schema.Literals(["recent", "all", "section-0", "section-1"])
const DraftValueSchema = Schema.Literals(["", "is:", "!env", "   ", "level:error", "timeout"])
const FilterKeySchema = Schema.Literals(["is", "level", "environment", "priority"])
const CountSchema = Schema.Int.check(Schema.isBetween({ minimum: -2, maximum: 12 }))
const IndexSchema = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 10 }))

const SearchBarEventSchema = Schema.Union([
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
]) satisfies Schema.Schema<SearchBarEvent>

describe("SearchBar 交互状态不变量", () => {
  it.prop(
    "任意随机事件序列下状态机永不抛错、状态与聚焦标记一致、索引与草稿满足转移后不变量",
    { events: Schema.Array(SearchBarEventSchema).check(Schema.isMaxLength(40)) },
    ({ events }) => {
      let current = initialSearchBarSnapshot()
      for (const event of events) {
        const previous = current
        current = transitionSearchBar(previous, event)
        const stateName = current.value

        assert.strictEqual(current.hasTag("focused"), FOCUSED_STATES.has(stateName))
        assert.isTrue(Number.isInteger(current.context.activeIndex))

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
            current.context.tab !== null && event.tabIds.some((tab) => tab === current.context.tab),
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
          assert.strictEqual(current.context.activeIndex, 0)
          assert.strictEqual(current.context.draft, event.value)
        }

        if (event.type === "OPEN_OPERATOR") {
          assert.strictEqual(current.value, "operator")
          assert.strictEqual(current.context.tokenIndex, event.index)
        }

        if (event.type === "CLOSE_OPERATOR" && previous.value === "operator") {
          assert.strictEqual(current.value, "idle")
        }
      }
    },
  )
})

describe("SearchBar 交互规则", () => {
  it("初始状态为 idle，空输入聚焦后进入 browsing 且没有选中建议", () => {
    const initial = initialSearchBarSnapshot()
    assert.strictEqual(initial.value, "idle")

    const focused = transitionSearchBar(initial, { type: "FOCUS_INPUT" })
    assert.strictEqual(focused.value, "browsing")
    assert.strictEqual(focused.context.activeIndex, -1)
  })

  it("browsing 中下键选中第一项，上键从第一项循环到末项", () => {
    const focused = run([{ type: "FOCUS_INPUT" }])
    const down = transitionSearchBar(focused, { type: "ARROW_DOWN", count: 3 })
    assert.strictEqual(down.value, "browsing")
    assert.strictEqual(down.context.activeIndex, 0)

    const up = transitionSearchBar(down, { type: "ARROW_UP", count: 3 })
    assert.strictEqual(up.value, "browsing")
    assert.strictEqual(up.context.activeIndex, 2)
  })

  it("输入非空草稿进入 suggesting 并选中第一项", () => {
    const snapshot = run([{ type: "FOCUS_INPUT" }, { type: "CHANGE_DRAFT", value: "is:" }])

    assert.strictEqual(snapshot.value, "suggesting")
    assert.strictEqual(snapshot.context.activeIndex, 0)
    assert.strictEqual(snapshot.context.draft, "is:")
  })

  it("Escape 折叠建议但保留草稿，点击输入框重新打开 suggesting", () => {
    const suggesting = run([{ type: "FOCUS_INPUT" }, { type: "CHANGE_DRAFT", value: "is:" }])
    const dismissed = transitionSearchBar(suggesting, { type: "ESCAPE" })
    assert.strictEqual(dismissed.value, "dismissed")
    assert.strictEqual(dismissed.context.draft, "is:")

    const reopened = transitionSearchBar(dismissed, { type: "CLICK_INPUT" })
    assert.strictEqual(reopened.value, "suggesting")
    assert.strictEqual(reopened.context.activeIndex, 0)
    assert.strictEqual(reopened.context.draft, "is:")
  })

  it("草稿清空后回到 browsing 并取消选中项", () => {
    const snapshot = run([
      { type: "FOCUS_INPUT" },
      { type: "CHANGE_DRAFT", value: "is:" },
      { type: "ESCAPE" },
      { type: "CLICK_INPUT" },
      { type: "CHANGE_DRAFT", value: "" },
    ])

    assert.strictEqual(snapshot.value, "browsing")
    assert.strictEqual(snapshot.context.activeIndex, -1)
    assert.strictEqual(snapshot.context.draft, "")
  })

  it("选择 key 建议保留否定前缀，并选中第一项", () => {
    const snapshot = run([
      { type: "FOCUS_INPUT" },
      { type: "CHANGE_DRAFT", value: "!env" },
      { type: "APPLY_KEY_SUGGESTION", key: "environment" },
    ])

    assert.strictEqual(snapshot.context.draft, "!environment:")
    assert.strictEqual(snapshot.value, "suggesting")
    assert.strictEqual(snapshot.context.activeIndex, 0)
  })

  it("BLUR 的 clearDraft 为 false 时回到 idle 并保留空白草稿", () => {
    const snapshot = run([
      { type: "FOCUS_INPUT" },
      { type: "CHANGE_DRAFT", value: "   " },
      { type: "BLUR", clearDraft: false },
    ])

    assert.strictEqual(snapshot.value, "idle")
    assert.strictEqual(snapshot.context.draft, "   ")
  })

  it("BLUR 的 clearDraft 为 true 时回到 idle 并清空草稿", () => {
    const snapshot = run([
      { type: "FOCUS_INPUT" },
      { type: "CHANGE_DRAFT", value: "!environment:prod" },
      { type: "BLUR", clearDraft: true },
    ])

    assert.strictEqual(snapshot.value, "idle")
    assert.strictEqual(snapshot.context.draft, "")
  })
})
