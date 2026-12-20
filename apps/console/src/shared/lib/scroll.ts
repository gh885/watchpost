export function scrollElementIntoView(element: HTMLElement): void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  element.scrollIntoView({
    behavior: reduced ? "auto" : "smooth",
    block: "start",
  })
}
