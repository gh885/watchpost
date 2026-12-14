import { IconCheckmark } from "@sentry/icons/checkmark"
import { IconChevron } from "@sentry/icons/chevron"
import { IconSearch } from "@sentry/icons/search"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/index.ts"

import { IssueFilterHeading } from "./IssueFilterHeading.tsx"

export function IssueEnvironmentFilter({
  values,
  value,
  onChange,
}: {
  readonly values: readonly string[]
  readonly value: string | undefined
  readonly onChange: (value: string | undefined) => void
}) {
  const { t } = useTranslation("issues")
  const [query, setQuery] = useState("")
  const selected = value?.split(",").filter(Boolean) ?? []
  const selectedSet = new Set(selected)
  const matches = [...new Set([...values, ...selected])].filter((item) =>
    item.toLowerCase().includes(query.toLowerCase()),
  )
  const allSelected =
    selected.length === 0 ||
    (values.length > 0 &&
      selected.length === values.length &&
      values.every((environment) => selectedSet.has(environment)))
  const shown =
    selected[0] !== undefined && selected[0].length + (selected[1]?.length ?? 0) <= 23
      ? selected.slice(0, 2)
      : selected.slice(0, 1)
  const remaining = allSelected ? 0 : selected.length - shown.length
  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) setQuery("")
      }}
    >
      <DropdownMenuTrigger
        data-slot="button"
        className="console-environment-filter"
        render={<Button variant="outline" size="lg" />}
      >
        <span className="truncate">{allSelected ? t("feed.allEnvs") : shown.join(", ")}</span>
        {remaining > 0 ? <span data-slot="issue-filter-count">{`+${remaining}`}</span> : null}
        <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent data-issue-filter="environment" align="start" sideOffset={6}>
        <DropdownMenuGroup>
          <IssueFilterHeading
            title={t("filters.environments")}
            hint={t("filters.environmentsHint")}
            action={
              selected.length === 0 ? undefined : (
                <Button
                  data-slot="issue-filter-reset"
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    onChange(undefined)
                  }}
                >
                  {t("filters.reset")}
                </Button>
              )
            }
          />
          <InputGroup data-slot="issue-filter-search">
            <InputGroupAddon>
              <IconSearch aria-hidden="true" className="size-4" />
            </InputGroupAddon>
            <InputGroupInput
              aria-label={t("filters.searchEnvironments")}
              placeholder={t("filters.search")}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
              }}
              onKeyDown={(event) => {
                if (!["Escape", "Tab", "ArrowDown", "ArrowUp"].includes(event.key))
                  event.stopPropagation()
              }}
            />
          </InputGroup>
          {matches.map((environment) => {
            const checked = selectedSet.has(environment)
            return (
              <DropdownMenuCheckboxItem
                key={environment}
                checked={checked}
                closeOnClick={false}
                onCheckedChange={() => {
                  const next = checked
                    ? selected.filter((item) => item !== environment)
                    : [...selected, environment]
                  onChange(next.length > 0 ? next.join(",") : undefined)
                }}
              >
                <span data-slot="issue-filter-check" data-checked={checked} aria-hidden="true">
                  {checked ? <IconCheckmark size="xs" /> : null}
                </span>
                <span className="truncate">{environment}</span>
              </DropdownMenuCheckboxItem>
            )
          })}
          {matches.length === 0 ? (
            <div data-slot="issue-filter-empty">{t("filters.noEnvironments")}</div>
          ) : null}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
