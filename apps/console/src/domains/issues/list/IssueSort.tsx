import { IconChevron } from "@sentry/icons/chevron"
import { IconSort } from "@sentry/icons/sort"
import { useTranslation } from "react-i18next"

import type { IssuesSearch } from "#/domains/issues/search/params.ts"
import { Button } from "@/components/ui/button.tsx"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"

export function IssueSort({
  value,
  onChange,
}: {
  readonly value: IssuesSearch["sort"]
  readonly onChange: (value: IssuesSearch["sort"]) => void
}) {
  const { t } = useTranslation("issues")
  const options = [
    {
      value: "recommended",
      label: t("sort.recommended"),
      description: t("sort.recommendedDescription"),
    },
    { value: "lastSeen", label: t("columns.lastSeen"), description: t("sort.lastSeenDescription") },
    { value: "age", label: t("feed.age"), description: t("sort.ageDescription") },
    { value: "trends", label: t("sort.trends"), description: t("sort.trendsDescription") },
    { value: "events", label: t("columns.eventCount"), description: t("sort.eventsDescription") },
    { value: "users", label: t("feed.users"), description: t("sort.usersDescription") },
  ] as const
  const active = value ?? "recommended"
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-slot="button"
        className="min-w-44"
        render={<Button variant="outline" size="lg" />}
      >
        <IconSort aria-hidden="true" className="size-3.5" />
        <span>{options.find((option) => option.value === active)?.label}</span>
        <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6} data-issue-filter="sort">
        <DropdownMenuRadioGroup
          value={active}
          onValueChange={(next) => {
            const option = options.find((item) => item.value === next)
            if (option) onChange(option.value === "recommended" ? undefined : option.value)
          }}
        >
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value} closeOnClick>
              <span data-slot="issue-sort-option" className="flex flex-col gap-0.5 font-normal">
                <span className="leading-4">{option.label}</span>
                <span className="text-xs text-muted-foreground">{option.description}</span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
