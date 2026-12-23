import {
  MAX_TOKEN_EXPIRES_DAYS,
  PERMISSION_RESOURCES,
  scopesFromSelection,
  type AuthScope,
  type PermissionSelection,
  type ProjectId,
} from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { compact } from "#/shared/object.ts"
import { AppForm, useAppForm } from "@/components/form/form.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Checkbox } from "@/components/ui/checkbox.tsx"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item.tsx"
import { Label } from "@/components/ui/label.tsx"
import { ScrollArea } from "@/components/ui/scroll-area.tsx"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.tsx"

import {
  parseExpiryDays,
  permissionLevelLabel,
  permissionResourceDescription,
  permissionResourceLabel,
} from "./token-permissions.ts"

const INITIAL_LEVELS: PermissionSelection = {}
const INITIAL_PROJECT_IDS: ProjectId[] = []

export function CreateTokenDialog(p: {
  readonly projects: readonly { readonly projectId: ProjectId; readonly slug: string }[]
  readonly onClose: () => void
  readonly onSubmit: (payload: {
    readonly name?: string | undefined
    readonly scopes: readonly AuthScope[]
    readonly projectIds: readonly ProjectId[]
    readonly expiresInDays?: number | undefined
  }) => Promise<void>
}) {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")

  const form = useAppForm({
    defaultValues: {
      name: "",
      levels: INITIAL_LEVELS,
      projectIds: INITIAL_PROJECT_IDS,
      expiresInDays: "",
    },
    onSubmit: async ({ value }) => {
      const trimmedName = value.name.trim()
      const scopes = scopesFromSelection(value.levels)
      const days = parseExpiryDays(value.expiresInDays)
      await p.onSubmit(
        compact({
          name: trimmedName === "" ? undefined : trimmedName,
          scopes,
          projectIds: value.projectIds,
          expiresInDays: days === undefined || Number.isNaN(days) ? undefined : days,
        }),
      )
    },
  })

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) p.onClose()
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("tokens.create")}</DialogTitle>
          <DialogDescription>{t("tokens.createDescription")}</DialogDescription>
        </DialogHeader>
        <AppForm form={form} className="flex flex-col gap-4">
          <form.AppField name="name">
            {(field) => (
              <field.TextField
                label={t("tokens.name.label")}
                placeholder={t("tokens.name.placeholder")}
              />
            )}
          </form.AppField>
          <form.AppField
            name="levels"
            validators={{
              onDynamic: ({ value }) =>
                scopesFromSelection(value).length > 0 ? undefined : t("tokens.previewEmpty"),
            }}
          >
            {(field) => {
              const scopes = scopesFromSelection(field.state.value)
              return (
                <field.FieldControl label={t("tokens.permissions.label")}>
                  {({ invalid, describedBy }) => (
                    <>
                      <div className="overflow-hidden rounded-lg border">
                        <ItemGroup>
                          {PERMISSION_RESOURCES.map((resource, index) => {
                            const currentLevel = field.state.value[resource.id] ?? "none"
                            const label = permissionResourceLabel(t, resource.id)
                            return (
                              <div
                                key={resource.id}
                                className={index > 0 ? "border-t border-border" : undefined}
                              >
                                <Item size="xs">
                                  <ItemContent>
                                    <ItemTitle className="font-normal">{label}</ItemTitle>
                                    <ItemDescription className="text-xs">
                                      {permissionResourceDescription(t, resource.id)}
                                    </ItemDescription>
                                  </ItemContent>
                                  <ItemActions>
                                    <Select
                                      value={currentLevel}
                                      onValueChange={(next) => {
                                        const matched = resource.levels.find(
                                          (level) => level.id === next,
                                        )
                                        field.handleChange({
                                          ...field.state.value,
                                          [resource.id]: matched?.id ?? "none",
                                        })
                                      }}
                                      onOpenChange={(open) => {
                                        if (!open) field.handleBlur()
                                      }}
                                    >
                                      <SelectTrigger
                                        size="sm"
                                        className="w-40 shrink-0"
                                        aria-label={label}
                                        aria-invalid={invalid}
                                        aria-describedby={describedBy}
                                      >
                                        <SelectValue>
                                          {permissionLevelLabel(t, currentLevel)}
                                        </SelectValue>
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="none">
                                          {permissionLevelLabel(t, "none")}
                                        </SelectItem>
                                        {resource.levels.map((level) => (
                                          <SelectItem key={level.id} value={level.id}>
                                            {permissionLevelLabel(t, level.id)}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </ItemActions>
                                </Item>
                              </div>
                            )
                          })}
                        </ItemGroup>
                      </div>
                      {scopes.length > 0 ? (
                        <p className="font-mono text-xs text-muted-foreground">
                          {scopes.join(", ")}
                        </p>
                      ) : invalid ? null : (
                        <p className="font-mono text-xs text-muted-foreground">
                          {t("tokens.previewEmpty")}
                        </p>
                      )}
                    </>
                  )}
                </field.FieldControl>
              )
            }}
          </form.AppField>
          <form.AppField name="projectIds">
            {(field) => {
              const selectedProjects = new Set(field.state.value)
              return (
                <field.FieldControl
                  label={t("tokens.projects.label")}
                  description={t("tokens.projects.description")}
                >
                  <ScrollArea className="max-h-40">
                    <div className="flex flex-col gap-2 pr-3">
                      {p.projects.map((project) => (
                        <div key={project.projectId} className="flex items-center gap-2">
                          <Checkbox
                            id={`token-project-${project.projectId}`}
                            checked={selectedProjects.has(project.projectId)}
                            onCheckedChange={(checked) => {
                              const next = checked
                                ? [...field.state.value, project.projectId]
                                : field.state.value.filter((id) => id !== project.projectId)
                              field.handleChange(next)
                            }}
                          />
                          <Label htmlFor={`token-project-${project.projectId}`}>
                            {project.slug}
                          </Label>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                </field.FieldControl>
              )
            }}
          </form.AppField>
          <form.AppField
            name="expiresInDays"
            validators={{
              onDynamic: ({ value }) => {
                const days = parseExpiryDays(value)
                if (days === undefined) return undefined
                return Number.isFinite(days) && days >= 1 && days <= MAX_TOKEN_EXPIRES_DAYS
                  ? undefined
                  : t("tokens.expiry.invalid", { max: MAX_TOKEN_EXPIRES_DAYS })
              },
            }}
          >
            {(field) => (
              <field.TextField
                label={t("tokens.expiry.label")}
                placeholder={t("tokens.expiry.placeholder")}
                type="number"
                min={1}
                max={MAX_TOKEN_EXPIRES_DAYS}
              />
            )}
          </form.AppField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={p.onClose}>
              {tc("actions.cancel")}
            </Button>
            <form.SubmitButton>{t("tokens.create")}</form.SubmitButton>
          </DialogFooter>
        </AppForm>
      </DialogContent>
    </Dialog>
  )
}
