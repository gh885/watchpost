import { createFileRoute } from "@tanstack/react-router"

import { SettingsSectionPlaceholder } from "#/layout/SettingsSectionPlaceholder.tsx"
import { pageHead } from "#/shared/router/route.ts"

export const Route = createFileRoute("/_app/settings/organization/$section")({
  head: pageHead("nav:settings.scopes.organization"),
  component: OrganizationSectionRoute,
})

function OrganizationSectionRoute() {
  const { section } = Route.useParams()
  return <SettingsSectionPlaceholder scope="organization" section={section} />
}
