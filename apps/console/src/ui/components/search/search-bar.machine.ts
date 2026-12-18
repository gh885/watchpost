import { assign, emit, fromPromise, setup } from "xstate"

import {
  parseSearchQuery,
  type SearchFilterKeyOption,
  type SearchFilterValueOption,
  type SearchToken,
} from "./query.ts"

export type SearchSuggestion =
  | { readonly kind: "recent"; readonly query: string }
  | { readonly kind: "key"; readonly filterKey: SearchFilterKeyOption }
  | {
      readonly kind: "value"
      readonly filterKey: SearchFilterKeyOption
      readonly value: string
      readonly label: string
      readonly description?: string | undefined
      readonly count?: number | undefined
      readonly negated: boolean
    }

type AsyncValuesQuery = {
  readonly contextKey: string
  readonly valuePart: string
  readonly getValues: (
    search: string,
    signal?: AbortSignal,
  ) => Promise<readonly SearchFilterValueOption[]>
}

type SearchBarInput = {
  readonly initialTab: string
  readonly parseDraft?: (query: string) => SearchToken[]
}

type SearchBarContext = {
  readonly parseDraft: (query: string) => SearchToken[]
  readonly draft: string
  readonly editingIndex: number | null
  readonly operatorIndex: number | null
  readonly activeIndex: number
  readonly tab: string
  readonly tabTouched: boolean
  readonly asyncQuery: AsyncValuesQuery | null
  readonly asyncCache: Readonly<Record<string, readonly SearchFilterValueOption[]>>
  readonly asyncResult: {
    readonly contextKey: string
    readonly values: readonly SearchFilterValueOption[]
  } | null
}

type SearchBarEvent =
  | { readonly type: "FOCUS_INPUT" }
  | { readonly type: "CLICK_INPUT" }
  | { readonly type: "BLUR" }
  | { readonly type: "CHANGE_DRAFT"; readonly value: string }
  | { readonly type: "ARROW_DOWN"; readonly count: number }
  | { readonly type: "ARROW_UP"; readonly count: number }
  | { readonly type: "HOVER_ITEM"; readonly index: number }
  | { readonly type: "LEAVE_LIST" }
  | { readonly type: "ESCAPE" }
  | { readonly type: "COMMIT_DRAFT" }
  | { readonly type: "BACKSPACE_EMPTY" }
  | { readonly type: "SELECT_SUGGESTION"; readonly suggestion: SearchSuggestion }
  | { readonly type: "BEGIN_EDIT_TOKEN"; readonly index: number; readonly value: string }
  | { readonly type: "EDIT_TEXT_TOKEN"; readonly index: number; readonly value: string }
  | { readonly type: "REMOVE_TOKEN"; readonly index: number }
  | { readonly type: "OPEN_OPERATOR"; readonly index: number }
  | { readonly type: "CLOSE_OPERATOR" }
  | { readonly type: "SET_OPERATOR"; readonly index: number; readonly negated: boolean }
  | { readonly type: "PICK_PREVIEW_TOKEN"; readonly key: string; readonly negated: boolean }
  | { readonly type: "SELECT_TAB"; readonly tab: string }
  | {
      readonly type: "MOVE_TAB"
      readonly direction: 1 | -1
      readonly tabIds: readonly string[]
      readonly activeTab: string
    }
  | { readonly type: "CLEAR_ALL" }
  | { readonly type: "SYNC_ASYNC_QUERY"; readonly query: AsyncValuesQuery | null }

export const committableDraftTokens = (
  draft: string,
  parseDraft: (query: string) => SearchToken[] = parseSearchQuery,
): SearchToken[] =>
  parseDraft(draft.trim()).filter((token) => token.type !== "filter" || token.value !== "")

const hasAsyncCache = (
  cache: Readonly<Record<string, readonly SearchFilterValueOption[]>>,
  key: string,
): boolean => Object.hasOwn(cache, key)

export const valueTokenOf = (
  suggestion: Extract<SearchSuggestion, { readonly kind: "value" }>,
): Extract<SearchToken, { readonly type: "filter" }> => ({
  type: "filter",
  key: suggestion.filterKey.key,
  value: suggestion.value,
  negated: suggestion.negated,
})

type SearchBarEmitted = { readonly type: "FOCUS_INPUT" }

const searchBarTypes: {
  input?: SearchBarInput
  context?: SearchBarContext
  events?: SearchBarEvent
  emitted?: SearchBarEmitted
} = {}

export const searchBarMachine = setup({
  types: searchBarTypes,
  actors: {
    fetchValues: fromPromise(
      async ({
        input,
        signal,
      }: {
        readonly input: AsyncValuesQuery | null
        readonly signal: AbortSignal
      }): Promise<{
        readonly contextKey: string
        readonly values: readonly SearchFilterValueOption[]
      }> => {
        if (input === null) return { contextKey: "", values: [] }
        try {
          const values = await input.getValues(input.valuePart, signal)
          return { contextKey: input.contextKey, values }
        } catch {
          return { contextKey: input.contextKey, values: [] }
        }
      },
    ),
  },
  guards: {
    isDraftEmpty: ({ context }) => context.draft === "",
    isEventValueEmpty: ({ event }) => event.type === "CHANGE_DRAFT" && event.value === "",
    isEditTextEmpty: ({ event }) => event.type === "EDIT_TEXT_TOKEN" && event.value === "",
    hasCommittableDraft: ({ context }) =>
      committableDraftTokens(context.draft, context.parseDraft).length > 0,
    isRecentSuggestion: ({ event }) =>
      event.type === "SELECT_SUGGESTION" && event.suggestion.kind === "recent",
    isKeySuggestion: ({ event }) =>
      event.type === "SELECT_SUGGESTION" && event.suggestion.kind === "key",
    isValueSuggestion: ({ event }) =>
      event.type === "SELECT_SUGGESTION" && event.suggestion.kind === "value",
    isAsyncCleared: ({ event }) => event.type === "SYNC_ASYNC_QUERY" && event.query === null,
    isAsyncSameKey: ({ context, event }) =>
      event.type === "SYNC_ASYNC_QUERY" &&
      event.query !== null &&
      context.asyncQuery?.contextKey === event.query.contextKey,
    isAsyncCached: ({ context, event }) =>
      event.type === "SYNC_ASYNC_QUERY" &&
      event.query !== null &&
      hasAsyncCache(context.asyncCache, event.query.contextKey),
    isAsyncNewUncached: ({ context, event }) =>
      event.type === "SYNC_ASYNC_QUERY" &&
      event.query !== null &&
      context.asyncQuery?.contextKey !== event.query.contextKey &&
      !hasAsyncCache(context.asyncCache, event.query.contextKey),
  },
  actions: {
    onFocusInput: emit({ type: "FOCUS_INPUT" }),
    onClearTokens: () => {},
    onCommitDraft: () => {},
    onCommitEditingToken: () => {},
    onSelectRecent: () => {},
    onAppendValueSuggestion: () => {},
    onReplaceValueSuggestion: () => {},
    onRemoveToken: () => {},
    onRemoveLastToken: () => {},
    onSetOperator: () => {},
    clearDraft: assign({ draft: "" }),
    clearEditState: assign({ editingIndex: null, operatorIndex: null }),
    resetEditAndDraft: assign({ editingIndex: null, operatorIndex: null, draft: "" }),
    setDraftFromEvent: assign({
      draft: ({ context, event }) => (event.type === "CHANGE_DRAFT" ? event.value : context.draft),
      activeIndex: 0,
    }),
    setBrowseActiveIndex: assign({ activeIndex: -1 }),
    setSuggestActiveIndex: assign({ activeIndex: 0 }),
    hoverItem: assign({
      activeIndex: ({ context, event }) =>
        event.type === "HOVER_ITEM" ? event.index : context.activeIndex,
    }),
    browseArrowDown: assign({
      activeIndex: ({ context, event }) => {
        if (event.type !== "ARROW_DOWN" || event.count <= 0) return context.activeIndex
        return (context.activeIndex + 1) % event.count
      },
    }),
    browseArrowUp: assign({
      activeIndex: ({ context, event }) => {
        if (event.type !== "ARROW_UP" || event.count <= 0) return context.activeIndex
        return context.activeIndex <= 0 ? event.count - 1 : context.activeIndex - 1
      },
    }),
    listArrowDown: assign({
      activeIndex: ({ context, event }) => {
        if (event.type !== "ARROW_DOWN" || event.count <= 0) return context.activeIndex
        return (context.activeIndex + 1) % event.count
      },
    }),
    listArrowUp: assign({
      activeIndex: ({ context, event }) => {
        if (event.type !== "ARROW_UP" || event.count <= 0) return context.activeIndex
        return (context.activeIndex - 1 + event.count) % event.count
      },
    }),
    applyKeySuggestion: assign({
      draft: ({ context, event }) => {
        if (event.type !== "SELECT_SUGGESTION" || event.suggestion.kind !== "key") {
          return context.draft
        }
        const negated = context.draft.trim().startsWith("!")
        return `${negated ? "!" : ""}${event.suggestion.filterKey.key}:`
      },
      activeIndex: 0,
    }),
    applyPreviewToken: assign({
      draft: ({ context, event }) => {
        if (event.type !== "PICK_PREVIEW_TOKEN") return context.draft
        return `${event.negated ? "!" : ""}${event.key}:`
      },
      activeIndex: 0,
    }),
    beginEditingToken: assign({
      editingIndex: ({ context, event }) =>
        event.type === "BEGIN_EDIT_TOKEN" ? event.index : context.editingIndex,
      operatorIndex: null,
      draft: ({ context, event }) =>
        event.type === "BEGIN_EDIT_TOKEN" ? event.value : context.draft,
      activeIndex: 0,
    }),
    beginEditTextToken: assign({
      editingIndex: null,
      operatorIndex: null,
      draft: ({ context, event }) =>
        event.type === "EDIT_TEXT_TOKEN" ? event.value : context.draft,
      activeIndex: 0,
    }),
    setOperatorTarget: assign({
      operatorIndex: ({ context, event }) =>
        event.type === "OPEN_OPERATOR" ? event.index : context.operatorIndex,
      editingIndex: null,
    }),
    clearOperatorTarget: assign({ operatorIndex: null }),
    selectTab: assign({
      tab: ({ context, event }) => (event.type === "SELECT_TAB" ? event.tab : context.tab),
      tabTouched: true,
      activeIndex: -1,
    }),
    moveTab: assign({
      tab: ({ context, event }) => {
        if (event.type !== "MOVE_TAB" || event.tabIds.length === 0) return context.tab
        const current = event.tabIds.indexOf(event.activeTab)
        const next =
          event.tabIds[(current + event.direction + event.tabIds.length) % event.tabIds.length]
        return next ?? context.tab
      },
      tabTouched: true,
      activeIndex: 0,
    }),
    setAsyncQuery: assign({
      asyncQuery: ({ context, event }) =>
        event.type === "SYNC_ASYNC_QUERY" ? event.query : context.asyncQuery,
    }),
    clearAsyncQuery: assign({ asyncQuery: null }),
    applyCachedAsyncResult: assign({
      asyncQuery: ({ context, event }) =>
        event.type === "SYNC_ASYNC_QUERY" ? event.query : context.asyncQuery,
      asyncResult: ({ context, event }) => {
        if (event.type !== "SYNC_ASYNC_QUERY" || event.query === null) return context.asyncResult
        const values = context.asyncCache[event.query.contextKey]
        return values === undefined ? null : { contextKey: event.query.contextKey, values }
      },
    }),
  },
}).createMachine({
  id: "searchBar",
  type: "parallel",
  context: ({ input }) => ({
    parseDraft: input.parseDraft ?? parseSearchQuery,
    draft: "",
    editingIndex: null,
    operatorIndex: null,
    activeIndex: 0,
    tab: input.initialTab,
    tabTouched: false,
    asyncQuery: null,
    asyncCache: {},
    asyncResult: null,
  }),
  states: {
    interaction: {
      initial: "idle",
      states: {
        idle: {
          entry: "clearEditState",
          on: {
            FOCUS_INPUT: [
              { guard: "isDraftEmpty", target: "focused.browsing" },
              { target: "focused.suggesting" },
            ],
            CLICK_INPUT: [
              { guard: "isDraftEmpty", target: "focused.browsing" },
              { target: "focused.suggesting" },
            ],
            CHANGE_DRAFT: [
              {
                guard: "isEventValueEmpty",
                actions: "setDraftFromEvent",
                target: "focused.browsing",
              },
              { actions: "setDraftFromEvent", target: "focused.suggesting" },
            ],
            BEGIN_EDIT_TOKEN: [
              {
                guard: "hasCommittableDraft",
                actions: ["onCommitDraft", "beginEditingToken"],
                target: "focused.editingToken",
              },
              { actions: "beginEditingToken", target: "focused.editingToken" },
            ],
            EDIT_TEXT_TOKEN: [
              {
                guard: "isEditTextEmpty",
                actions: ["onRemoveToken", "beginEditTextToken", "onFocusInput"],
                target: "focused.browsing",
              },
              {
                actions: ["onRemoveToken", "beginEditTextToken", "onFocusInput"],
                target: "focused.suggesting",
              },
            ],
            OPEN_OPERATOR: {
              actions: "setOperatorTarget",
              target: "operator",
            },
            REMOVE_TOKEN: {
              actions: "onRemoveToken",
            },
            CLEAR_ALL: {
              actions: ["onClearTokens", "resetEditAndDraft", "onFocusInput"],
              target: "focused.browsing",
            },
          },
        },
        operator: {
          on: {
            OPEN_OPERATOR: { actions: "setOperatorTarget" },
            CLOSE_OPERATOR: { actions: "clearOperatorTarget", target: "idle" },
            SET_OPERATOR: {
              actions: ["onSetOperator", "clearOperatorTarget"],
              target: "idle",
            },
            REMOVE_TOKEN: {
              actions: ["onRemoveToken", "clearOperatorTarget"],
              target: "idle",
            },
            FOCUS_INPUT: [
              { guard: "isDraftEmpty", actions: "clearOperatorTarget", target: "focused.browsing" },
              { actions: "clearOperatorTarget", target: "focused.suggesting" },
            ],
            BEGIN_EDIT_TOKEN: {
              actions: ["clearOperatorTarget", "beginEditingToken"],
              target: "focused.editingToken",
            },
            CLEAR_ALL: {
              actions: ["onClearTokens", "resetEditAndDraft", "onFocusInput"],
              target: "focused.browsing",
            },
          },
        },
        focused: {
          initial: "browsing",
          on: {
            OPEN_OPERATOR: {
              actions: "setOperatorTarget",
              target: "operator",
            },
            REMOVE_TOKEN: {
              actions: "onRemoveToken",
            },
            CLEAR_ALL: {
              actions: ["onClearTokens", "resetEditAndDraft", "onFocusInput"],
              target: ".browsing",
            },
          },
          states: {
            browsing: {
              entry: "setBrowseActiveIndex",
              on: {
                CHANGE_DRAFT: [
                  { guard: "isEventValueEmpty", actions: "setDraftFromEvent" },
                  { actions: "setDraftFromEvent", target: "suggesting" },
                ],
                PICK_PREVIEW_TOKEN: {
                  actions: ["applyPreviewToken", "onFocusInput"],
                  target: "suggesting",
                },
                SELECT_TAB: {
                  actions: ["selectTab", "onFocusInput"],
                },
                MOVE_TAB: {
                  actions: "moveTab",
                },
                ARROW_DOWN: { actions: "browseArrowDown" },
                ARROW_UP: { actions: "browseArrowUp" },
                HOVER_ITEM: { actions: "hoverItem" },
                LEAVE_LIST: { actions: "setBrowseActiveIndex" },
                SELECT_SUGGESTION: [
                  {
                    guard: "isRecentSuggestion",
                    actions: [
                      "onSelectRecent",
                      "clearDraft",
                      "setBrowseActiveIndex",
                      "onFocusInput",
                    ],
                  },
                  {
                    guard: "isKeySuggestion",
                    actions: ["applyKeySuggestion", "onFocusInput"],
                    target: "suggesting",
                  },
                ],
                BEGIN_EDIT_TOKEN: {
                  actions: "beginEditingToken",
                  target: "editingToken",
                },
                EDIT_TEXT_TOKEN: [
                  {
                    guard: "isEditTextEmpty",
                    actions: ["onRemoveToken", "beginEditTextToken", "onFocusInput"],
                  },
                  {
                    actions: ["onRemoveToken", "beginEditTextToken", "onFocusInput"],
                    target: "suggesting",
                  },
                ],
                BACKSPACE_EMPTY: { actions: "onRemoveLastToken" },
                ESCAPE: { target: "dismissed" },
                BLUR: { target: "#searchBar.interaction.idle" },
              },
            },
            suggesting: {
              entry: "setSuggestActiveIndex",
              on: {
                CHANGE_DRAFT: [
                  {
                    guard: "isEventValueEmpty",
                    actions: "setDraftFromEvent",
                    target: "browsing",
                  },
                  { actions: "setDraftFromEvent" },
                ],
                ARROW_DOWN: { actions: "listArrowDown" },
                ARROW_UP: { actions: "listArrowUp" },
                HOVER_ITEM: { actions: "hoverItem" },
                SELECT_SUGGESTION: [
                  {
                    guard: "isRecentSuggestion",
                    actions: ["onSelectRecent", "clearDraft", "onFocusInput"],
                    target: "browsing",
                  },
                  {
                    guard: "isKeySuggestion",
                    actions: ["applyKeySuggestion", "onFocusInput"],
                  },
                  {
                    guard: "isValueSuggestion",
                    actions: ["onAppendValueSuggestion", "clearDraft", "onFocusInput"],
                    target: "browsing",
                  },
                ],
                COMMIT_DRAFT: {
                  guard: "hasCommittableDraft",
                  actions: ["onCommitDraft", "clearDraft"],
                  target: "browsing",
                },
                BEGIN_EDIT_TOKEN: [
                  {
                    guard: "hasCommittableDraft",
                    actions: ["onCommitDraft", "beginEditingToken"],
                    target: "editingToken",
                  },
                  {
                    actions: "beginEditingToken",
                    target: "editingToken",
                  },
                ],
                EDIT_TEXT_TOKEN: [
                  {
                    guard: "isEditTextEmpty",
                    actions: ["onRemoveToken", "beginEditTextToken", "onFocusInput"],
                    target: "browsing",
                  },
                  { actions: ["onRemoveToken", "beginEditTextToken", "onFocusInput"] },
                ],
                ESCAPE: { target: "dismissed" },
                BLUR: [
                  {
                    guard: "hasCommittableDraft",
                    actions: ["onCommitDraft", "clearDraft"],
                    target: "#searchBar.interaction.idle",
                  },
                  { target: "#searchBar.interaction.idle" },
                ],
              },
            },
            editingToken: {
              entry: "setSuggestActiveIndex",
              on: {
                CHANGE_DRAFT: { actions: "setDraftFromEvent" },
                ARROW_DOWN: { actions: "listArrowDown" },
                ARROW_UP: { actions: "listArrowUp" },
                HOVER_ITEM: { actions: "hoverItem" },
                SELECT_SUGGESTION: {
                  guard: "isValueSuggestion",
                  actions: ["onReplaceValueSuggestion", "resetEditAndDraft"],
                  target: "#searchBar.interaction.idle",
                },
                COMMIT_DRAFT: {
                  actions: ["onCommitEditingToken", "resetEditAndDraft"],
                  target: "#searchBar.interaction.idle",
                },
                BLUR: {
                  actions: ["onCommitEditingToken", "resetEditAndDraft"],
                  target: "#searchBar.interaction.idle",
                },
                ESCAPE: {
                  actions: "resetEditAndDraft",
                  target: "#searchBar.interaction.idle",
                },
                FOCUS_INPUT: {
                  actions: "resetEditAndDraft",
                  target: "browsing",
                },
                REMOVE_TOKEN: {
                  actions: ["onRemoveToken", "resetEditAndDraft"],
                  target: "#searchBar.interaction.idle",
                },
              },
            },
            dismissed: {
              on: {
                CLICK_INPUT: [
                  { guard: "isDraftEmpty", target: "browsing" },
                  { target: "suggesting" },
                ],
                FOCUS_INPUT: [
                  { guard: "isDraftEmpty", target: "browsing" },
                  { target: "suggesting" },
                ],
                CHANGE_DRAFT: [
                  { guard: "isEventValueEmpty", actions: "setDraftFromEvent", target: "browsing" },
                  { actions: "setDraftFromEvent", target: "suggesting" },
                ],
                COMMIT_DRAFT: {
                  guard: "hasCommittableDraft",
                  actions: ["onCommitDraft", "clearDraft"],
                },
                BEGIN_EDIT_TOKEN: [
                  {
                    guard: "hasCommittableDraft",
                    actions: ["onCommitDraft", "beginEditingToken"],
                    target: "editingToken",
                  },
                  { actions: "beginEditingToken", target: "editingToken" },
                ],
                EDIT_TEXT_TOKEN: [
                  {
                    guard: "isEditTextEmpty",
                    actions: ["onRemoveToken", "beginEditTextToken", "onFocusInput"],
                    target: "browsing",
                  },
                  {
                    actions: ["onRemoveToken", "beginEditTextToken", "onFocusInput"],
                    target: "suggesting",
                  },
                ],
                BACKSPACE_EMPTY: { actions: "onRemoveLastToken" },
                BLUR: [
                  {
                    guard: "hasCommittableDraft",
                    actions: ["onCommitDraft", "clearDraft"],
                    target: "#searchBar.interaction.idle",
                  },
                  { target: "#searchBar.interaction.idle" },
                ],
              },
            },
          },
        },
      },
    },
    asyncLookup: {
      initial: "idle",
      states: {
        idle: {
          on: {
            SYNC_ASYNC_QUERY: [
              { guard: "isAsyncCleared", actions: "clearAsyncQuery" },
              { guard: "isAsyncCached", actions: "applyCachedAsyncResult", target: "ready" },
              { actions: "setAsyncQuery", target: "debouncing" },
            ],
          },
        },
        debouncing: {
          after: {
            200: { target: "loading" },
          },
          on: {
            SYNC_ASYNC_QUERY: [
              { guard: "isAsyncCleared", actions: "clearAsyncQuery", target: "idle" },
              { guard: "isAsyncSameKey" },
              { guard: "isAsyncCached", actions: "applyCachedAsyncResult", target: "ready" },
              {
                guard: "isAsyncNewUncached",
                actions: "setAsyncQuery",
                target: "debouncing",
                reenter: true,
              },
            ],
          },
        },
        loading: {
          invoke: {
            src: "fetchValues",
            input: ({ context }) => context.asyncQuery,
            onDone: {
              target: "ready",
              actions: assign({
                asyncCache: ({ context, event }) => ({
                  ...context.asyncCache,
                  [event.output.contextKey]: event.output.values,
                }),
                asyncResult: ({ event }) => event.output,
              }),
            },
          },
          on: {
            SYNC_ASYNC_QUERY: [
              { guard: "isAsyncCleared", actions: "clearAsyncQuery", target: "idle" },
              { guard: "isAsyncSameKey" },
              { guard: "isAsyncCached", actions: "applyCachedAsyncResult", target: "ready" },
              { guard: "isAsyncNewUncached", actions: "setAsyncQuery", target: "debouncing" },
            ],
          },
        },
        ready: {
          on: {
            SYNC_ASYNC_QUERY: [
              { guard: "isAsyncCleared", actions: "clearAsyncQuery", target: "idle" },
              { guard: "isAsyncSameKey" },
              { guard: "isAsyncCached", actions: "applyCachedAsyncResult" },
              { guard: "isAsyncNewUncached", actions: "setAsyncQuery", target: "debouncing" },
            ],
          },
        },
      },
    },
  },
})
