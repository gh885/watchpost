import { createFileRoute, Outlet } from "@tanstack/react-router"

export const Route = createFileRoute("/_app/settings/organization")({
  staticData: { settingsScope: "organization" },
  component: Outlet,
})
