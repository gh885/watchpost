import { IconCheckmark } from "@sentry/icons/checkmark"
import { useTranslation } from "react-i18next"

import { EventCopyAsDropdown } from "#/domains/events/detail/EventCopyAsDropdown.tsx"
import { copyWithToast } from "#/shared/clipboard.ts"
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu.tsx"

import { TypeIcon } from "./BreadcrumbTypeIcon.tsx"
import { formatBreadcrumbsAsMarkdown, formatBreadcrumbsAsText } from "./export.ts"
import type { FilterOption } from "./format.ts"
import type { BreadcrumbView } from "./parse.ts"

export function CopyDropdown({
  crumbs,
  size,
}: {
  readonly crumbs: readonly BreadcrumbView[]
  readonly size: "sm" | "default"
}) {
  const { t } = useTranslation("issues")
  const copy = (text: string) => {
    void copyWithToast(text, t("feed.copied"), t("feed.copyError"))
  }
  return (
    <EventCopyAsDropdown menu size={size}>
      <DropdownMenuItem
        onClick={() => {
          copy(formatBreadcrumbsAsMarkdown(crumbs))
        }}
      >
        {t("detail.copyAs.markdown")}
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={() => {
          copy(formatBreadcrumbsAsText(crumbs))
        }}
      >
        {t("detail.event.copyAsText")}
      </DropdownMenuItem>
    </EventCopyAsDropdown>
  )
}

function FilterOptionRow({
  option,
  selected,
  onToggle,
}: {
  readonly option: FilterOption
  readonly selected: boolean
  readonly onToggle: (value: string, checked: boolean) => void
}) {
  return (
    <li>
      <DropdownMenuCheckboxItem
        checked={selected}
        onCheckedChange={(checked) => {
          onToggle(option.value, checked)
        }}
      >
        <span
          className="console-issue-detail-breadcrumbs-filter-check"
          data-checked={selected || undefined}
        >
          {selected && <IconCheckmark aria-hidden="true" />}
        </span>
        {option.kind === "type" ? (
          <>
            <span className="console-issue-detail-breadcrumbs-type-icon" data-type={option.type}>
              <TypeIcon type={option.type} />
            </span>
            <span>{option.label}</span>
          </>
        ) : (
          <span className="console-issue-detail-breadcrumbs-filter-level" data-level={option.level}>
            {option.label}
          </span>
        )}
      </DropdownMenuCheckboxItem>
    </li>
  )
}

export function FilterMenu({
  options,
  filters,
  onToggle,
  onClear,
}: {
  readonly options: readonly FilterOption[]
  readonly filters: readonly string[]
  readonly onToggle: (value: string, checked: boolean) => void
  readonly onClear: () => void
}) {
  const { t } = useTranslation("issues")
  const typeOptions = options.filter((option) => option.kind === "type")
  const levelOptions = options.filter((option) => option.kind === "level")
  const selectedFilters = new Set(filters)
  return (
    <DropdownMenuContent align="end" sideOffset={6}>
      <div className="console-issue-detail-breadcrumbs-filter-menu">
        <div className="console-issue-detail-breadcrumbs-filter-header">
          <span>{t("detail.breadcrumbs.filterBy")}</span>
          <button
            type="button"
            className="console-issue-detail-breadcrumbs-filter-clear"
            disabled={filters.length === 0}
            onClick={onClear}
          >
            {t("detail.breadcrumbs.clear")}
          </button>
        </div>
        <hr className="console-issue-detail-breadcrumbs-filter-separator" />
        <ul className="console-issue-detail-breadcrumbs-filter-list">
          {typeOptions.length > 0 && (
            <li>
              <div className="console-issue-detail-breadcrumbs-filter-section">
                {t("detail.breadcrumbs.types")}
              </div>
              <ul className="console-issue-detail-breadcrumbs-filter-options">
                {typeOptions.map((option) => (
                  <FilterOptionRow
                    key={option.value}
                    option={option}
                    selected={selectedFilters.has(option.value)}
                    onToggle={onToggle}
                  />
                ))}
              </ul>
            </li>
          )}
          {levelOptions.length > 0 && (
            <li>
              <div className="console-issue-detail-breadcrumbs-filter-section">
                {t("detail.breadcrumbs.levels")}
              </div>
              <ul className="console-issue-detail-breadcrumbs-filter-options">
                {levelOptions.map((option) => (
                  <FilterOptionRow
                    key={option.value}
                    option={option}
                    selected={selectedFilters.has(option.value)}
                    onToggle={onToggle}
                  />
                ))}
              </ul>
            </li>
          )}
        </ul>
      </div>
    </DropdownMenuContent>
  )
}
