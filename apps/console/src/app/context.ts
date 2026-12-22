import type { QueryClient } from "@tanstack/react-query"
import { redirect } from "@tanstack/react-router"

import { authClient, sessionQueries } from "#/auth/client.ts"
import { organizationQueries } from "#/domains/organizations/queries.ts"
import { projectQueries } from "#/domains/projects/queries.ts"
import { decodeOrganizationId } from "#/shared/api/ids.ts"

let activeUserId: string | undefined

export async function ensureConsoleContext(queryClient: QueryClient) {
  const session = await queryClient.query(sessionQueries.current())
  if (session === null) {
    activeUserId = undefined
    throw redirect({ to: "/login", search: {} })
  }
  if (activeUserId !== undefined && activeUserId !== session.user.id) {
    await queryClient.cancelQueries()
    queryClient.removeQueries({
      predicate: (query) => query.queryKey[0] !== "auth",
    })
  }
  activeUserId = session.user.id

  const organizations = await queryClient.query(organizationQueries.list(true))
  const activeOrganization =
    organizations.find(
      (organization) => organization.id === session.session.activeOrganizationId,
    ) ?? organizations[0]

  if (
    activeOrganization !== undefined &&
    activeOrganization.id !== session.session.activeOrganizationId
  ) {
    await authClient.organization.setActive({ organizationId: activeOrganization.id })
    queryClient.setQueryData(sessionQueries.current().queryKey, {
      ...session,
      session: { ...session.session, activeOrganizationId: activeOrganization.id },
    })
  }

  const organizationId =
    activeOrganization === undefined ? undefined : decodeOrganizationId(activeOrganization.id)
  const projects =
    organizationId === undefined ? [] : await queryClient.query(projectQueries.list(organizationId))

  return {
    session,
    userId: session.user.id,
    organizationId,
    organizations,
    projects,
  }
}

export async function signOutConsole(queryClient: QueryClient): Promise<void> {
  await authClient.signOut()
  activeUserId = undefined
  await queryClient.cancelQueries()
  queryClient.clear()
}
