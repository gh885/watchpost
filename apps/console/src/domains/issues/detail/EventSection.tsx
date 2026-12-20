import { IconChevron } from "@sentry/icons/chevron"
import { Option } from "effect"
import { useEffect, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { readStored, writeStored } from "#/shared/lib/storage.ts"
import { Separator } from "@/index.ts"

const STORAGE_PREFIX = "issue-details-fold-section-collapse:"

const initialCollapsedState = (storageKey: string, initialCollapse: boolean): boolean =>
  Option.match(readStored(storageKey), {
    onNone: () => initialCollapse,
    onSome: (stored) => stored === "true",
  })

export function EventSection({
  id,
  title,
  actions,
  empty,
  deferred = false,
  initialCollapse = false,
  persistKey,
  children,
}: {
  readonly id: string
  readonly title: string
  readonly actions?: ReactNode
  readonly empty?: string | undefined
  readonly deferred?: boolean
  readonly initialCollapse?: boolean
  readonly persistKey?: string
  readonly children?: ReactNode
}) {
  const { t } = useTranslation("issues")
  const storageKey = `${STORAGE_PREFIX}${persistKey ?? id}`
  const [collapsed, setCollapsed] = useState(() =>
    initialCollapsedState(storageKey, initialCollapse),
  )

  const updateCollapsed = (next: boolean) => {
    setCollapsed(next)
    writeStored(storageKey, next ? "true" : "false")
  }

  useEffect(() => {
    const openForHash = () => {
      if (window.location.hash !== `#${id}`) return
      setCollapsed(false)
      writeStored(storageKey, "false")
    }
    if (window.location.hash === `#${id}`) openForHash()
    window.addEventListener("hashchange", openForHash)
    return () => {
      window.removeEventListener("hashchange", openForHash)
    }
  }, [id, storageKey])

  useEffect(() => {
    if (collapsed || window.location.hash !== `#${id}`) return
    document.getElementById(id)?.scrollIntoView()
  }, [collapsed, id])

  return (
    <>
      <Separator className="console-issue-detail-event-rule" />
      <section
        id={id}

        aria-label={title}
        className="scroll-mt-34"
        data-deferred={(deferred && !collapsed) || undefined}
        data-collapsed={collapsed || undefined}
      >
        <div className="console-issue-detail-event-title-row">
          <button
            type="button"
            className="console-issue-detail-event-trigger"
            aria-expanded={!collapsed}
            aria-controls={collapsed ? undefined : `${id}-panel`}
            aria-label={
              collapsed
                ? t("detail.event.expandSection", { title })
                : t("detail.event.collapseSection", { title })
            }
            data-slot="event-section-trigger"
            onClick={() => {
              updateCollapsed(!collapsed)
            }}
          >
            <IconChevron
              direction={collapsed ? "right" : "down"}
              aria-hidden="true"
              className="console-issue-detail-event-chevron"
            />
            <span>{title}</span>
          </button>
          {!collapsed && actions !== undefined && (
            <div className="console-issue-detail-event-actions">{actions}</div>
          )}
        </div>
        {!collapsed && (
          <div id={`${id}-panel`} className="console-issue-detail-event-content">
            {empty === undefined ? (
              children
            ) : (
              <p className="m-0 text-xs text-muted-foreground">{empty}</p>
            )}
          </div>
        )}
      </section>
    </>
  )
}
