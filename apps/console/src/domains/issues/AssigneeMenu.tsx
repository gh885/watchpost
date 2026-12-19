import { Option } from "effect"
import { memo, useState } from "react"
import { useTranslation } from "react-i18next"

import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import {
  Avatar,
  AvatarFallback,
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/index.ts"

export const AssigneeMenu = memo(function AssigneeMenu({
  assigneeId,
  assignee: resolvedAssignee,
  members,
  currentUserId,
  disabled,
  onAssign,
  size = "sm",
}: {
  readonly assigneeId: Option.Option<string>
  readonly assignee?: OrganizationMember | undefined
  readonly members: readonly OrganizationMember[]
  readonly currentUserId: string | undefined
  readonly disabled: boolean
  readonly onAssign: (value: Option.Option<string>) => void
  readonly size?: "sm" | "default"
}) {
  const { t } = useTranslation("issues")
  const [open, setOpen] = useState(false)
  const currentId = Option.getOrUndefined(assigneeId)
  const assignee =
    resolvedAssignee ??
    (currentId === undefined ? undefined : members.find((member) => member.id === currentId))
  const initials = assignee?.name.slice(0, 1).toUpperCase()
  const label = assignee?.name ?? t("feed.unassigned")

  return (
    <Combobox
      open={open}
      onOpenChange={setOpen}
      disabled={disabled}
      items={members}
      value={assignee ?? null}
      onValueChange={(member) => {
        onAssign(
          member === null || member.id === currentId ? Option.none() : Option.some(member.id),
        )
        setOpen(false)
      }}
      itemToStringLabel={(member) => member.name}
      itemToStringValue={(member) => member.id}
      isItemEqualToValue={(member, value) => member.id === value.id}
      filter={(member, query) =>
        `${member.name} ${member.email}`.toLowerCase().includes(query.trim().toLowerCase())
      }
    >
      <Tooltip>
        <TooltipTrigger
          data-slot="issue-assignee"
          data-size={size}
          data-assigned={assignee ? true : undefined}
          render={
            <ComboboxTrigger
              disabled={disabled}
              render={<button type="button" aria-label={t("feed.assign")} disabled={disabled} />}
            />
          }
        >
          <Avatar data-unassigned={initials === undefined || undefined}>
            <AvatarFallback>{initials}</AvatarFallback>
          </Avatar>
          {size !== "sm" && (
            <span data-slot="issue-assignee-name" className="text-xs">
              {label}
            </span>
          )}
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <ComboboxContent align="end" data-issue-menu="assignee" sideOffset={4} className="w-72">
        <div
          data-slot="issue-assignee-header"
          className="flex items-center justify-between px-3 py-2"
        >
          <strong className="font-medium">{t("feed.assignee")}</strong>
          <button
            type="button"
            className="cursor-pointer border-0 bg-transparent p-0 text-accent-foreground disabled:cursor-default disabled:text-disabled"
            disabled={Option.isNone(assigneeId) || disabled}
            onClick={() => {
              onAssign(Option.none())
              setOpen(false)
            }}
          >
            {t("feed.clearAssignee")}
          </button>
        </div>
        <ComboboxInput
          placeholder={t("feed.searchMembers")}
          aria-label={t("feed.searchMembers")}
          showTrigger={false}
        />
        <ComboboxList>
          <ComboboxGroup>
            <ComboboxLabel>{t("feed.members")}</ComboboxLabel>
            <ComboboxCollection>
              {(member: OrganizationMember) => (
                <ComboboxItem key={member.id} value={member}>
                  <Avatar>
                    <AvatarFallback>{member.name.slice(0, 1).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1 truncate">
                    {member.name}
                    {member.id === currentUserId ? ` ${t("feed.you")}` : ""}
                  </span>
                </ComboboxItem>
              )}
            </ComboboxCollection>
          </ComboboxGroup>
        </ComboboxList>
        <ComboboxEmpty>{t("feed.noMembers")}</ComboboxEmpty>
      </ComboboxContent>
    </Combobox>
  )
})
