import { createFileRoute } from "@tanstack/react-router"

import { pageHead } from "#/shared/router/route.ts"
import { SettingsSectionPlaceholder } from "#/shared/ui/SettingsPlaceholder.tsx"

export const Route = createFileRoute("/_app/settings/account/$section")({
  head: pageHead("nav:settings.scopes.account"),
  component: AccountSectionRoute,
})

function AccountSectionRoute() {
  const { section } = Route.useParams()
  return <SettingsSectionPlaceholder scope="account" section={section} />
}
