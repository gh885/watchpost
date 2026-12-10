import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Option } from "effect"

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
import type { OrganizationMember } from "#/domains/organizations/queries.ts"

export function AssigneeMenu({
  assigneeId,
  members,
  currentUserId,
  disabled,
  onAssign,
  size = "sm",
}: {
  readonly assigneeId: Option.Option<string>
  readonly members: readonly OrganizationMember[]
  readonly currentUserId: string | undefined
  readonly disabled: boolean
  readonly onAssign: (value: Option.Option<string>) => void
  readonly size?: "sm" | "default"
}) {
  const { t } = useTranslation("issues")
  const [open, setOpen] = useState(false)
  const currentAssigneeId = Option.getOrUndefined(assigneeId)
  const assignee = members.find((member) => member.id === currentAssigneeId)
  const initials = assignee?.name.slice(0, 1).toUpperCase()

  return (
    <Combobox
      open={open}
      onOpenChange={setOpen}
      disabled={disabled}
      items={members}
      value={assignee ?? null}
      onValueChange={(member) => {
        onAssign(
          member === null || member.id === currentAssigneeId
            ? Option.none()
            : Option.some(member.id),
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
          data-assigned={assignee === undefined ? undefined : true}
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
          {size === "sm" ? null : (
            <span data-slot="issue-assignee-name">{assignee?.name ?? t("feed.unassigned")}</span>
          )}
        </TooltipTrigger>
        <TooltipContent>{assignee?.name ?? t("feed.unassigned")}</TooltipContent>
      </Tooltip>
      <ComboboxContent align="end" data-issue-menu="assignee" sideOffset={4}>
        <div data-slot="issue-assignee-header">
          <strong>{t("feed.assignee")}</strong>
          <button
            type="button"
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
}
