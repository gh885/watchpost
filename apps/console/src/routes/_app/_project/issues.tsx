import { createFileRoute, Outlet } from "@tanstack/react-router"

export const Route = createFileRoute("/_app/_project/issues")({
  staticData: { section: "issues" },
  component: Outlet,
})
