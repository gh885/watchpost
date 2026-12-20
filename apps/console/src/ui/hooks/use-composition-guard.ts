import { useCallback, useRef, type CompositionEvent, type KeyboardEvent } from "react"

const COMPOSITION_GUARD_MS = 50

export function useCompositionGuard() {
  const lastCompositionEndAt = useRef(-Infinity)

  const onCompositionEnd = useCallback((event: CompositionEvent) => {
    lastCompositionEndAt.current = event.timeStamp
  }, [])

  const isComposingEvent = useCallback(
    (event: KeyboardEvent) =>
      event.nativeEvent.isComposing ||
      event.key === "Process" ||
      Math.abs(event.timeStamp - lastCompositionEndAt.current) < COMPOSITION_GUARD_MS,
    [],
  )

  return { onCompositionEnd, isComposingEvent } as const
}
