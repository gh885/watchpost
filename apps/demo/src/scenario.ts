export const DEMO_ORG = { slug: "watchpost-demo", name: "Watchpost Demo" } as const

export const DEMO_TEAMS = [
  { key: "frontend", name: "Frontend" },
  { key: "backend", name: "Backend" },
] as const

export const DEMO_OWNER_EMAIL = "demo@watchpost.dev"

export const DEMO_USERS = [
  {
    email: DEMO_OWNER_EMAIL,
    name: "Demo Owner",
    password: "26e04009-da5d-4ec5-9d9f-63fe23abfa23",
    role: "owner",
    team: "frontend",
  },
  {
    email: "manager@watchpost.dev",
    name: "Demo Manager",
    password: "demo-member-password",
    role: "manager",
    team: "backend",
  },
  {
    email: "member-a@watchpost.dev",
    name: "Demo Member A",
    password: "demo-member-password",
    role: "member",
    team: "frontend",
  },
  {
    email: "member-b@watchpost.dev",
    name: "Demo Member B",
    password: "demo-member-password",
    role: "member",
    team: "backend",
  },
  {
    email: "billing@watchpost.dev",
    name: "Demo Billing",
    password: "demo-member-password",
    role: "billing",
    team: undefined,
  },
  {
    email: "outsider@watchpost.dev",
    name: "Demo Outsider",
    password: "demo-member-password",
    role: "member",
    team: undefined,
  },
] as const

export const DEMO_OUTSIDER_EMAIL = "outsider@watchpost.dev"

export const DEMO_INVITATION = {
  email: "invited@watchpost.dev",
  role: "member",
} as const

export const DEMO_PROJECTS = [
  { id: "1001", slug: "storefront-web", platform: "javascript", team: "frontend", kind: "web" },
  { id: "1002", slug: "checkout-api", platform: "python", team: "backend", kind: "api" },
  { id: "1003", slug: "billing-worker", platform: "go", team: "backend", kind: "worker" },
] as const

export type DemoProject = (typeof DEMO_PROJECTS)[number]

export const DEMO_SCALE_ISSUES = { smoke: 2, demo: 8, large: 24 } as const

export type DemoScale = keyof typeof DEMO_SCALE_ISSUES

export type DemoEmail = (typeof DEMO_USERS)[number]["email"]

export type DemoTeamKey = (typeof DEMO_TEAMS)[number]["key"]
