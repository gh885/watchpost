import { createFileRoute, Outlet } from "@tanstack/react-router"

export const Route = createFileRoute("/_app/_project/events")({
  staticData: { section: "events" },
  component: Outlet,
})
