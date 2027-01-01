import { cn } from "cn"
import { createContext, useContext, useState, type ReactNode } from "react"

const ScrollElementContext = createContext<HTMLDivElement | null>(null)

export function ScrollContainer({
  className,
  children,
}: {
  readonly className?: string
  readonly children: ReactNode
}) {
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  return (
    <ScrollElementContext value={element}>
      <div
        ref={setElement}
        data-scroll-restoration-id="console-scroll"
        className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain p-4", className)}
      >
        {children}
      </div>
    </ScrollElementContext>
  )
}

export function useScrollElement(): HTMLDivElement | null {
  return useContext(ScrollElementContext)
}
