import { useEffect, useState, type RefObject } from "react"

export function useStuck(ref: RefObject<HTMLElement | null>, top: number): boolean {
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    const element = ref.current
    if (element === null) return undefined
    let frame: number | null = null
    const measure = () => {
      frame = null
      setStuck(element.getBoundingClientRect().top <= top + 0.5)
    }
    const schedule = () => {
      frame ??= requestAnimationFrame(measure)
    }
    schedule()
    document.addEventListener("scroll", schedule, { capture: true, passive: true })
    window.addEventListener("resize", schedule, { passive: true })
    return () => {
      if (frame !== null) cancelAnimationFrame(frame)
      document.removeEventListener("scroll", schedule, { capture: true })
      window.removeEventListener("resize", schedule)
    }
  }, [ref, top])
  return stuck
}
