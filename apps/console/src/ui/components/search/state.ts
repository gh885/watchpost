export type SearchBarMode =
  | { readonly kind: "idle" }
  | { readonly kind: "browsing"; readonly activeIndex: number }
  | { readonly kind: "suggesting"; readonly activeIndex: number }
  | { readonly kind: "editingToken"; readonly index: number; readonly activeIndex: number }
  | { readonly kind: "operator"; readonly index: number }
  | { readonly kind: "dismissed" }

export type SearchBarState = {
  readonly mode: SearchBarMode
  readonly draft: string
  readonly tab: string | null
}

export type SearchBarAction =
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

export const INITIAL_SEARCH_BAR_STATE: SearchBarState = {
  mode: { kind: "idle" },
  draft: "",
  tab: null,
}

const openModeForDraft = (draft: string): SearchBarMode =>
  draft === "" ? { kind: "browsing", activeIndex: -1 } : { kind: "suggesting", activeIndex: 0 }

const moveIndexDown = (activeIndex: number, count: number): number =>
  count <= 0 ? activeIndex : (activeIndex + 1) % count

const moveBrowseUp = (activeIndex: number, count: number): number =>
  count <= 0 ? activeIndex : activeIndex <= 0 ? count - 1 : activeIndex - 1

const moveListUp = (activeIndex: number, count: number): number =>
  count <= 0 ? activeIndex : (activeIndex - 1 + count) % count

export function isSearchBarFocused(mode: SearchBarMode): boolean {
  return (
    mode.kind === "browsing" ||
    mode.kind === "suggesting" ||
    mode.kind === "editingToken" ||
    mode.kind === "dismissed"
  )
}

// fallow-ignore-next-line complexity -- 搜索栏全部交互状态迁移集中在一个 reducer
export function searchBarReducer(state: SearchBarState, action: SearchBarAction): SearchBarState {
  switch (action.type) {
    case "FOCUS_INPUT": {
      if (state.mode.kind === "editingToken") {
        return { ...state, mode: { kind: "browsing", activeIndex: -1 }, draft: "" }
      }
      if (
        state.mode.kind === "idle" ||
        state.mode.kind === "operator" ||
        state.mode.kind === "dismissed"
      ) {
        return { ...state, mode: openModeForDraft(state.draft) }
      }
      return state
    }
    case "CLICK_INPUT": {
      if (state.mode.kind === "idle" || state.mode.kind === "dismissed") {
        return { ...state, mode: openModeForDraft(state.draft) }
      }
      return state
    }
    case "BLUR": {
      if (state.mode.kind === "editingToken") {
        return { ...state, mode: { kind: "idle" }, draft: "" }
      }
      if (isSearchBarFocused(state.mode)) {
        return {
          ...state,
          mode: { kind: "idle" },
          draft: action.clearDraft === true ? "" : state.draft,
        }
      }
      return state
    }
    case "CHANGE_DRAFT": {
      if (state.mode.kind === "editingToken") {
        return {
          ...state,
          mode: { ...state.mode, activeIndex: 0 },
          draft: action.value,
        }
      }
      return {
        ...state,
        mode: openModeForDraft(action.value),
        draft: action.value,
      }
    }
    case "ARROW_DOWN": {
      if (
        state.mode.kind === "browsing" ||
        state.mode.kind === "suggesting" ||
        state.mode.kind === "editingToken"
      ) {
        return {
          ...state,
          mode: { ...state.mode, activeIndex: moveIndexDown(state.mode.activeIndex, action.count) },
        }
      }
      return state
    }
    case "ARROW_UP": {
      if (state.mode.kind === "browsing") {
        return {
          ...state,
          mode: { ...state.mode, activeIndex: moveBrowseUp(state.mode.activeIndex, action.count) },
        }
      }
      if (state.mode.kind === "suggesting" || state.mode.kind === "editingToken") {
        return {
          ...state,
          mode: { ...state.mode, activeIndex: moveListUp(state.mode.activeIndex, action.count) },
        }
      }
      return state
    }
    case "HOVER_ITEM": {
      if (
        state.mode.kind === "browsing" ||
        state.mode.kind === "suggesting" ||
        state.mode.kind === "editingToken"
      ) {
        return { ...state, mode: { ...state.mode, activeIndex: action.index } }
      }
      return state
    }
    case "LEAVE_LIST": {
      if (state.mode.kind === "browsing") {
        return { ...state, mode: { kind: "browsing", activeIndex: -1 } }
      }
      return state
    }
    case "ESCAPE": {
      if (state.mode.kind === "editingToken") {
        return { ...state, mode: { kind: "idle" }, draft: "" }
      }
      if (state.mode.kind === "operator") {
        return { ...state, mode: { kind: "idle" } }
      }
      if (state.mode.kind === "browsing" || state.mode.kind === "suggesting") {
        return { ...state, mode: { kind: "dismissed" } }
      }
      return state
    }
    case "APPLY_KEY_SUGGESTION": {
      const negated = state.draft.trim().startsWith("!")
      return {
        ...state,
        mode: { kind: "suggesting", activeIndex: 0 },
        draft: `${negated ? "!" : ""}${action.key}:`,
      }
    }
    case "PICK_PREVIEW_TOKEN": {
      return {
        ...state,
        mode: { kind: "suggesting", activeIndex: 0 },
        draft: `${action.negated ? "!" : ""}${action.key}:`,
      }
    }
    case "FINISH_DRAFT": {
      return {
        ...state,
        mode:
          state.mode.kind === "dismissed"
            ? { kind: "dismissed" }
            : { kind: "browsing", activeIndex: -1 },
        draft: "",
      }
    }
    case "BEGIN_EDIT_TOKEN": {
      return {
        ...state,
        mode: { kind: "editingToken", index: action.index, activeIndex: 0 },
        draft: action.value,
      }
    }
    case "EDIT_TEXT_TOKEN": {
      return {
        ...state,
        mode: openModeForDraft(action.value),
        draft: action.value,
      }
    }
    case "FINISH_EDIT_TOKEN": {
      return { ...state, mode: { kind: "idle" }, draft: "" }
    }
    case "OPEN_OPERATOR": {
      return { ...state, mode: { kind: "operator", index: action.index } }
    }
    case "CLOSE_OPERATOR": {
      return state.mode.kind === "operator" ? { ...state, mode: { kind: "idle" } } : state
    }
    case "SELECT_TAB": {
      return {
        ...state,
        tab: action.tab,
        mode: state.mode.kind === "browsing" ? { kind: "browsing", activeIndex: -1 } : state.mode,
      }
    }
    case "MOVE_TAB": {
      if (action.tabIds.length === 0) return state
      const current = action.tabIds.indexOf(action.activeTab)
      const next =
        action.tabIds[(current + action.direction + action.tabIds.length) % action.tabIds.length]
      return {
        ...state,
        tab: next ?? state.tab,
        mode: state.mode.kind === "browsing" ? { kind: "browsing", activeIndex: 0 } : state.mode,
      }
    }
    case "CLEAR_ALL": {
      return {
        ...state,
        mode: { kind: "browsing", activeIndex: -1 },
        draft: "",
      }
    }
    default: {
      return state
    }
  }
}
