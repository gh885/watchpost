import { useTranslation } from "react-i18next"

import { EmptyState } from "@/components/empty-state.tsx"
import { Card, CardContent } from "@/components/ui/card.tsx"

import { PageHeader } from "./page-header.tsx"
import { SettingsPage } from "./settings-card.tsx"

export function SettingsPlaceholder({ title }: { readonly title: string }) {
  const { t } = useTranslation("settings")
  return (
    <>
      <PageHeader title={title} />
      <SettingsPage>
        <Card>
          <CardContent>
            <EmptyState title={t("placeholder.description")} description={t("placeholder.hint")} />
          </CardContent>
        </Card>
      </SettingsPage>
    </>
  )
}
