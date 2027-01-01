const SEARCH_INPUT_IDS = ["issue-search", "issue-event-search"] as const

export function focusSearchInput(): void {
  for (const id of SEARCH_INPUT_IDS) {
    const element = document.getElementById(id)
    if (element instanceof HTMLElement) {
      element.focus()
      return
    }
  }
}
