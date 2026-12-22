import { createFileRoute, Outlet } from "@tanstack/react-router"

import { AuthLayout } from "#/auth/AuthLayout.tsx"

export const Route = createFileRoute("/_auth")({
  component: AuthLayoutRoute,
})

function AuthLayoutRoute() {
  return (
    <AuthLayout>
      <Outlet />
    </AuthLayout>
  )
}
