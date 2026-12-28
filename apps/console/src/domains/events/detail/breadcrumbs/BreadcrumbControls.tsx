import type { ComponentProps } from "react"
import { useTranslation } from "react-i18next"

import { EventCopyAsDropdown } from "#/domains/events/detail/EventCopyAsDropdown.tsx"
import { copyWithToast } from "#/shared/clipboard.ts"
import { Button } from "@/components/ui/button.tsx"
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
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
  readonly size: NonNullable<ComponentProps<typeof EventCopyAsDropdown>["size"]>
}) {
  const { t } = useTranslation("issues")
  const copy = (text: string) => {
    void copyWithToast(text, t("feed.copied"), t("feed.copyError"))
  }
  return (
    <EventCopyAsDropdown size={size}>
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
    <DropdownMenuCheckboxItem
      checked={selected}
      onCheckedChange={(checked) => {
        onToggle(option.value, checked)
      }}
    >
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
    <DropdownMenuContent align="end" sideOffset={6} className="min-w-44">
      <div className="flex items-center justify-between gap-2 px-2 py-1">
        <span className="text-xs font-medium text-foreground">
          {t("detail.breadcrumbs.filterBy")}
        </span>
        {filters.length > 0 && (
          <Button variant="link" size="xs" className="h-auto text-xs" onClick={onClear}>
            {t("detail.breadcrumbs.clear")}
          </Button>
        )}
      </div>
      <DropdownMenuSeparator />
      {typeOptions.length > 0 && (
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("detail.breadcrumbs.types")}</DropdownMenuLabel>
          {typeOptions.map((option) => (
            <FilterOptionRow
              key={option.value}
              option={option}
              selected={selectedFilters.has(option.value)}
              onToggle={onToggle}
            />
          ))}
        </DropdownMenuGroup>
      )}
      {typeOptions.length > 0 && levelOptions.length > 0 && <DropdownMenuSeparator />}
      {levelOptions.length > 0 && (
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("detail.breadcrumbs.levels")}</DropdownMenuLabel>
          {levelOptions.map((option) => (
            <FilterOptionRow
              key={option.value}
              option={option}
              selected={selectedFilters.has(option.value)}
              onToggle={onToggle}
            />
          ))}
        </DropdownMenuGroup>
      )}
    </DropdownMenuContent>
  )
}
