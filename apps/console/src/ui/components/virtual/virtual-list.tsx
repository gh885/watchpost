import { useVirtualizer } from "@tanstack/react-virtual"
import { cn } from "cn"
import type { CSSProperties, ReactNode } from "react"

import { useScrollElement } from "@/components/scroll/scroll-container.tsx"

const DEFAULT_OVERSCAN = 6

const itemStyle = (start: number, gap: number, isLast: boolean): CSSProperties => ({
  position: "absolute",
  top: 0,
  left: 0,
  width: "100%",
  transform: `translateY(${start}px)`,
  paddingBottom: isLast ? undefined : `${gap}px`,
})

export function VirtualList<T>({
  items,
  getKey,
  renderItem,
  estimateSize,
  gap = 0,
  overscan = DEFAULT_OVERSCAN,
  className,
}: {
  readonly items: readonly T[]
  readonly getKey: (item: T, index: number) => string | number
  readonly renderItem: (item: T, index: number) => ReactNode
  readonly estimateSize: (item: T, index: number) => number
  readonly gap?: number
  readonly overscan?: number
  readonly className?: string
}) {
  const scrollElement = useScrollElement()
  // eslint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollElement,
    estimateSize: (index) => {
      const item = items[index]
      return item === undefined ? 0 : estimateSize(item, index)
    },
    getItemKey: (index) => {
      const item = items[index]
      return item === undefined ? index : getKey(item, index)
    },
    overscan,
    useFlushSync: false,
  })
  const virtualItems = virtualizer.getVirtualItems()

  if (virtualItems.length === 0) {
    return (
      <div className={cn("flex flex-col", className)} style={{ gap: `${gap}px` }}>
        {items.map((item, index) => (
          <div key={getKey(item, index)}>{renderItem(item, index)}</div>
        ))}
      </div>
    )
  }

  return (
    <div
      className={className}
      style={{ position: "relative", height: `${virtualizer.getTotalSize()}px` }}
    >
      {virtualItems.map((virtualItem) => {
        const item = items[virtualItem.index]
        if (item === undefined) return null
        return (
          <div
            key={virtualItem.key}
            ref={virtualizer.measureElement}
            data-index={virtualItem.index}
            style={itemStyle(virtualItem.start, gap, virtualItem.index === items.length - 1)}
          >
            {renderItem(item, virtualItem.index)}
          </div>
        )
      })}
    </div>
  )
}
