import { createFileRoute, Outlet } from "@tanstack/react-router"

export const Route = createFileRoute("/_app/settings")({
  staticData: { section: "settings" },
  component: Outlet,
})
