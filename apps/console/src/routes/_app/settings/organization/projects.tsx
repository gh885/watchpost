import { createFileRoute, Outlet } from "@tanstack/react-router"

import { organizationQueries } from "#/domains/organizations/queries.ts"

export const Route = createFileRoute("/_app/settings/organization/projects")({
  loader: async ({ context }) => {
    if (context.organizationId !== undefined) {
      await context.queryClient.query(organizationQueries.teams(context.organizationId))
    }
  },
  component: Outlet,
})
