import { useTranslation } from "react-i18next"

import { PageHeader } from "#/layout/PageHeader.tsx"
import { SettingsPage } from "#/domains/settings/SettingsCard.tsx"

export function SettingsPlaceholder({ title }: { readonly title: string }) {
  const { t } = useTranslation("settings")
  return (
    <>
      <PageHeader title={title} />
      <SettingsPage>
        <section className="flex flex-col gap-2 rounded-md border bg-card px-4 py-4">
          <p className="text-sm text-muted-foreground">{t("placeholder.description")}</p>
          <p className="text-xs text-muted-foreground">{t("placeholder.hint")}</p>
        </section>
      </SettingsPage>
    </>
  )
}
