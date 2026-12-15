function findScrollParent(element: HTMLElement): HTMLElement | null {
  let current = element.parentElement
  while (current !== null) {
    const { overflowY } = getComputedStyle(current)
    if (overflowY === "auto" || overflowY === "scroll") return current
    current = current.parentElement
  }
  return null
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
}

function readScrollTop(scroller: HTMLElement | null): number {
  return scroller === null ? window.scrollY : scroller.scrollTop
}

function writeScrollTop(scroller: HTMLElement | null, value: number): void {
  if (scroller === null) {
    window.scrollTo(0, value)
    return
  }
  scroller.scrollTop = value
}

let cancelActiveScroll: (() => void) | null = null

export function scrollElementIntoView(element: HTMLElement, offset: number, duration = 600): void {
  const scroller = findScrollParent(element)
  const from = readScrollTop(scroller)
  const to = from + element.getBoundingClientRect().top - offset
  cancelActiveScroll?.()
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    writeScrollTop(scroller, to)
    return
  }
  const start = performance.now()
  let frame = 0
  const stop = () => {
    cancelAnimationFrame(frame)
    window.removeEventListener("wheel", stop)
    window.removeEventListener("touchstart", stop)
    if (cancelActiveScroll === stop) cancelActiveScroll = null
  }
  const step = (now: number) => {
    const progress = Math.min((now - start) / duration, 1)
    writeScrollTop(scroller, from + (to - from) * easeInOutCubic(progress))
    if (progress < 1) frame = requestAnimationFrame(step)
    else stop()
  }
  cancelActiveScroll = stop
  window.addEventListener("wheel", stop, { passive: true })
  window.addEventListener("touchstart", stop, { passive: true })
  frame = requestAnimationFrame(step)
}
