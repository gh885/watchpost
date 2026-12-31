import { createFileRoute } from "@tanstack/react-router"

import { pageHead } from "#/shared/router/route.ts"
import { SettingsSectionPlaceholder } from "#/shared/ui/SettingsPlaceholder.tsx"

export const Route = createFileRoute("/_app/settings/organization/$section")({
  head: pageHead("nav:settings.scopes.organization"),
  component: OrganizationSectionRoute,
})

function OrganizationSectionRoute() {
  const { section } = Route.useParams()
  return <SettingsSectionPlaceholder scope="organization" section={section} />
}
