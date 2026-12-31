import type { ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { settingsSectionLabel } from "#/layout/settings-nav.ts"
import { PageHeader } from "#/shared/ui/PageHeader.tsx"
import { SettingsPage } from "#/shared/ui/SettingsCard.tsx"
import { Card, CardContent } from "@/components/ui/card.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

export function SettingsPlaceholder({ title }: { readonly title: string }) {
  const { t } = useTranslation("settings")
  return (
    <>
      <PageHeader title={title} />
      <SettingsPage>
        <Card>
          <CardContent>
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{t("placeholder.description")}</EmptyTitle>
                <EmptyDescription>{t("placeholder.hint")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardContent>
        </Card>
      </SettingsPage>
    </>
  )
}

export function SettingsSectionPlaceholder({
  scope,
  section,
  projectId,
}: {
  readonly scope: "account" | "organization" | "project"
  readonly section: string
  readonly projectId?: ProjectId
}) {
  const { t } = useTranslation("nav")
  return <SettingsPlaceholder title={settingsSectionLabel(t, scope, section, projectId)} />
}
