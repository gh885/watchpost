import { useEffect, useState, type RefObject } from "react"

export function useStuck(ref: RefObject<HTMLElement | null>, top: number): boolean {
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    const element = ref.current
    if (element === null) return undefined
    const update = () => {
      setStuck(element.getBoundingClientRect().top <= top + 0.5)
    }
    update()
    document.addEventListener("scroll", update, { capture: true, passive: true })
    window.addEventListener("resize", update)
    return () => {
      document.removeEventListener("scroll", update, { capture: true })
      window.removeEventListener("resize", update)
    }
  }, [ref, top])
  return stuck
}
