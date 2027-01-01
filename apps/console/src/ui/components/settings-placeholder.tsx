import { useTranslation } from "react-i18next"

import { Card, CardContent } from "@/components/ui/card.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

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
