import { createFileRoute, Outlet } from "@tanstack/react-router"

export const Route = createFileRoute("/_app/_project/performance")({
  staticData: { section: "performance" },
  component: Outlet,
})
