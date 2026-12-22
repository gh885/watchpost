import { assign, initialTransition, setup, transition } from "xstate"

export type SearchBarEvent =
  | { readonly type: "FOCUS_INPUT" }
  | { readonly type: "CLICK_INPUT" }
  | { readonly type: "BLUR"; readonly clearDraft?: boolean }
  | { readonly type: "CHANGE_DRAFT"; readonly value: string }
  | { readonly type: "ARROW_DOWN"; readonly count: number }
  | { readonly type: "ARROW_UP"; readonly count: number }
  | { readonly type: "HOVER_ITEM"; readonly index: number }
  | { readonly type: "LEAVE_LIST" }
  | { readonly type: "ESCAPE" }
  | { readonly type: "APPLY_KEY_SUGGESTION"; readonly key: string }
  | { readonly type: "PICK_PREVIEW_TOKEN"; readonly key: string; readonly negated: boolean }
  | { readonly type: "FINISH_DRAFT" }
  | { readonly type: "BEGIN_EDIT_TOKEN"; readonly index: number; readonly value: string }
  | { readonly type: "EDIT_TEXT_TOKEN"; readonly value: string }
  | { readonly type: "FINISH_EDIT_TOKEN" }
  | { readonly type: "OPEN_OPERATOR"; readonly index: number }
  | { readonly type: "CLOSE_OPERATOR" }
  | { readonly type: "SELECT_TAB"; readonly tab: string }
  | {
      readonly type: "MOVE_TAB"
      readonly direction: -1 | 1
      readonly tabIds: readonly string[]
      readonly activeTab: string
    }
  | { readonly type: "CLEAR_ALL" }

const moveIndexDown = (activeIndex: number, count: number): number =>
  count <= 0 ? activeIndex : (activeIndex + 1) % count

const moveBrowseUp = (activeIndex: number, count: number): number =>
  count <= 0 ? activeIndex : activeIndex <= 0 ? count - 1 : activeIndex - 1

const moveListUp = (activeIndex: number, count: number): number =>
  count <= 0 ? activeIndex : (activeIndex - 1 + count) % count

const searchBarTypes: {
  context?: {
    readonly draft: string
    readonly tab: string | null
    readonly activeIndex: number
    readonly tokenIndex: number
  }
  events?: SearchBarEvent
  tags?: "focused"
} = {}

const openForDraft = [
  { guard: "isDraftEmpty", target: "browsing", actions: "resetBrowseIndex" },
  { target: "suggesting", actions: "resetListIndex" },
] as const

const openForValue = [
  {
    guard: "isValueEmpty",
    target: ".browsing",
    actions: ["setDraftFromValue", "resetBrowseIndex"],
  },
  {
    target: ".suggesting",
    actions: ["setDraftFromValue", "resetListIndex"],
  },
] as const

const searchBarMachine = setup({
  types: searchBarTypes,
  guards: {
    isDraftEmpty: ({ context }) => context.draft === "",
    isValueEmpty: ({ event }) =>
      (event.type === "CHANGE_DRAFT" || event.type === "EDIT_TEXT_TOKEN") && event.value === "",
    hasTabs: ({ event }) => event.type === "MOVE_TAB" && event.tabIds.length > 0,
  },
  actions: {
    resetBrowseIndex: assign({ activeIndex: -1 }),
    resetListIndex: assign({ activeIndex: 0 }),
    clearDraft: assign({ draft: "" }),
    clearDraftOnBlur: assign({
      draft: ({ context, event }) =>
        event.type === "BLUR" && event.clearDraft === true ? "" : context.draft,
    }),
    setDraftFromValue: assign({
      draft: ({ context, event }) =>
        event.type === "CHANGE_DRAFT" || event.type === "EDIT_TEXT_TOKEN"
          ? event.value
          : context.draft,
    }),
    moveDown: assign({
      activeIndex: ({ context, event }) =>
        event.type === "ARROW_DOWN"
          ? moveIndexDown(context.activeIndex, event.count)
          : context.activeIndex,
    }),
    moveBrowseUp: assign({
      activeIndex: ({ context, event }) =>
        event.type === "ARROW_UP"
          ? moveBrowseUp(context.activeIndex, event.count)
          : context.activeIndex,
    }),
    moveListUp: assign({
      activeIndex: ({ context, event }) =>
        event.type === "ARROW_UP"
          ? moveListUp(context.activeIndex, event.count)
          : context.activeIndex,
    }),
    hoverItem: assign({
      activeIndex: ({ context, event }) =>
        event.type === "HOVER_ITEM" ? event.index : context.activeIndex,
    }),
    applyKeySuggestion: assign({
      draft: ({ context, event }) =>
        event.type === "APPLY_KEY_SUGGESTION"
          ? `${context.draft.trim().startsWith("!") ? "!" : ""}${event.key}:`
          : context.draft,
      activeIndex: 0,
    }),
    pickPreviewToken: assign({
      draft: ({ context, event }) =>
        event.type === "PICK_PREVIEW_TOKEN"
          ? `${event.negated ? "!" : ""}${event.key}:`
          : context.draft,
      activeIndex: 0,
    }),
    beginEditToken: assign({
      tokenIndex: ({ context, event }) =>
        event.type === "BEGIN_EDIT_TOKEN" ? event.index : context.tokenIndex,
      draft: ({ context, event }) =>
        event.type === "BEGIN_EDIT_TOKEN" ? event.value : context.draft,
      activeIndex: 0,
    }),
    openOperator: assign({
      tokenIndex: ({ context, event }) =>
        event.type === "OPEN_OPERATOR" ? event.index : context.tokenIndex,
    }),
    selectTab: assign({
      tab: ({ context, event }) => (event.type === "SELECT_TAB" ? event.tab : context.tab),
    }),
    moveTab: assign({
      tab: ({ context, event }) => {
        if (event.type !== "MOVE_TAB" || event.tabIds.length === 0) return context.tab
        const current = event.tabIds.indexOf(event.activeTab)
        const next =
          event.tabIds[(current + event.direction + event.tabIds.length) % event.tabIds.length]
        return next ?? context.tab
      },
    }),
  },
}).createMachine({
  id: "searchBar",
  initial: "idle",
  context: {
    draft: "",
    tab: null,
    activeIndex: -1,
    tokenIndex: 0,
  },
  on: {
    CHANGE_DRAFT: openForValue,
    APPLY_KEY_SUGGESTION: { target: ".suggesting", actions: "applyKeySuggestion" },
    PICK_PREVIEW_TOKEN: { target: ".suggesting", actions: "pickPreviewToken" },
    FINISH_DRAFT: { target: ".browsing", actions: ["clearDraft", "resetBrowseIndex"] },
    BEGIN_EDIT_TOKEN: { target: ".editingToken", actions: "beginEditToken" },
    EDIT_TEXT_TOKEN: openForValue,
    FINISH_EDIT_TOKEN: { target: ".idle", actions: "clearDraft" },
    OPEN_OPERATOR: { target: ".operator", actions: "openOperator" },
    SELECT_TAB: { actions: "selectTab" },
    MOVE_TAB: { guard: "hasTabs", actions: "moveTab" },
    CLEAR_ALL: { target: ".browsing", actions: ["clearDraft", "resetBrowseIndex"] },
  },
  states: {
    idle: {
      on: {
        FOCUS_INPUT: openForDraft,
        CLICK_INPUT: openForDraft,
      },
    },
    browsing: {
      tags: ["focused"],
      on: {
        BLUR: { target: "idle", actions: "clearDraftOnBlur" },
        ARROW_DOWN: { actions: "moveDown" },
        ARROW_UP: { actions: "moveBrowseUp" },
        HOVER_ITEM: { actions: "hoverItem" },
        LEAVE_LIST: { actions: "resetBrowseIndex" },
        ESCAPE: { target: "dismissed" },
        SELECT_TAB: { actions: ["selectTab", "resetBrowseIndex"] },
        MOVE_TAB: { guard: "hasTabs", actions: ["moveTab", "resetListIndex"] },
      },
    },
    suggesting: {
      tags: ["focused"],
      on: {
        BLUR: { target: "idle", actions: "clearDraftOnBlur" },
        ARROW_DOWN: { actions: "moveDown" },
        ARROW_UP: { actions: "moveListUp" },
        HOVER_ITEM: { actions: "hoverItem" },
        ESCAPE: { target: "dismissed" },
      },
    },
    editingToken: {
      tags: ["focused"],
      on: {
        FOCUS_INPUT: { target: "browsing", actions: ["clearDraft", "resetBrowseIndex"] },
        BLUR: { target: "idle", actions: "clearDraft" },
        CHANGE_DRAFT: { actions: ["setDraftFromValue", "resetListIndex"] },
        ARROW_DOWN: { actions: "moveDown" },
        ARROW_UP: { actions: "moveListUp" },
        HOVER_ITEM: { actions: "hoverItem" },
        ESCAPE: { target: "idle", actions: "clearDraft" },
      },
    },
    operator: {
      on: {
        FOCUS_INPUT: openForDraft,
        ESCAPE: { target: "idle" },
        CLOSE_OPERATOR: { target: "idle" },
      },
    },
    dismissed: {
      tags: ["focused"],
      on: {
        FOCUS_INPUT: openForDraft,
        CLICK_INPUT: openForDraft,
        BLUR: { target: "idle", actions: "clearDraftOnBlur" },
        FINISH_DRAFT: { actions: "clearDraft" },
      },
    },
  },
})

export type SearchBarSnapshot = ReturnType<typeof initialTransition<typeof searchBarMachine>>[0]

export const initialSearchBarSnapshot = (): SearchBarSnapshot =>
  initialTransition(searchBarMachine)[0]

export const transitionSearchBar = (
  snapshot: SearchBarSnapshot,
  event: SearchBarEvent,
): SearchBarSnapshot => transition(searchBarMachine, snapshot, event)[0]

export function activeIndexOf(snapshot: SearchBarSnapshot): number {
  if (
    snapshot.matches("browsing") ||
    snapshot.matches("suggesting") ||
    snapshot.matches("editingToken")
  ) {
    return snapshot.context.activeIndex
  }
  return 0
}
