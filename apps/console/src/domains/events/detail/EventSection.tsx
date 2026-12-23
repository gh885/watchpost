import { IconChevron } from "@sentry/icons/chevron"
import { Option } from "effect"
import { Activity, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { useStoredState } from "#/shared/storage.ts"
import { Separator } from "@/components/ui/separator.tsx"

const STORAGE_PREFIX = "issue-details-fold-section-collapse:"

const parseCollapsed = (raw: Option.Option<string>): boolean =>
  Option.exists(raw, (stored) => stored === "true")

const serializeCollapsed = (value: boolean): string => (value ? "true" : "false")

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
  const [collapsed, setCollapsed] = useStoredState(
    storageKey,
    parseCollapsed,
    serializeCollapsed,
    initialCollapse,
  )

  return (
    <>
      <Separator className="console-issue-detail-event-rule" />
      <section
        id={id}
        aria-label={title}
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
              setCollapsed(!collapsed)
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
        <Activity mode={collapsed ? "hidden" : "visible"}>
          <div id={`${id}-panel`} className="console-issue-detail-event-content">
            {empty === undefined ? (
              children
            ) : (
              <p className="m-0 text-xs text-muted-foreground">{empty}</p>
            )}
          </div>
        </Activity>
      </section>
    </>
  )
}
