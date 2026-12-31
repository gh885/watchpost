export const DEMO_ORG = { slug: "watchpost-demo", name: "Watchpost Demo" } as const

export const DEMO_TEAMS = [
  { key: "frontend", name: "Frontend" },
  { key: "backend", name: "Backend" },
] as const

export const DEMO_OWNER_EMAIL = "demo@watchpost.dev"
export const DEMO_OUTSIDER_EMAIL = "outsider@watchpost.dev"
export const DEMO_MANAGER_EMAIL = "manager@watchpost.dev"
export const DEMO_MEMBER_A_EMAIL = "member-a@watchpost.dev"
export const DEMO_MEMBER_B_EMAIL = "member-b@watchpost.dev"
export const DEMO_ONCALL_EMAIL = "oncall@watchpost.dev"
export const DEMO_WEBHOOK_URL = "https://hooks.example.com/watchpost-demo"
const DEMO_OWNER_PASSWORD = "26e04009-da5d-4ec5-9d9f-63fe23abfa23"
const DEMO_MEMBER_PASSWORD = "demo-member-password"

const user = <const E extends string, const R extends string, const T extends string | undefined>(
  email: E,
  name: string,
  role: R,
  team: T,
  password = DEMO_MEMBER_PASSWORD,
) => ({ email, name, password, role, team })

export const DEMO_OWNER = user(
  DEMO_OWNER_EMAIL,
  "Demo Owner",
  "owner",
  "frontend",
  DEMO_OWNER_PASSWORD,
)

export const DEMO_USERS = [
  DEMO_OWNER,
  user(DEMO_MANAGER_EMAIL, "Demo Manager", "manager", "backend"),
  user(DEMO_MEMBER_A_EMAIL, "Demo Member A", "member", "frontend"),
  user(DEMO_MEMBER_B_EMAIL, "Demo Member B", "member", "backend"),
  user("billing@watchpost.dev", "Demo Billing", "billing", undefined),
  user(DEMO_OUTSIDER_EMAIL, "Demo Outsider", "member", undefined),
] as const

export const DEMO_INVITATION = { email: "invited@watchpost.dev", role: "member" } as const

export const DEMO_PROJECTS = [
  { id: "1001", slug: "storefront-web", platform: "javascript", team: "frontend", kind: "web" },
  { id: "1002", slug: "checkout-api", platform: "python", team: "backend", kind: "api" },
  { id: "1003", slug: "billing-worker", platform: "go", team: "backend", kind: "worker" },
] as const

export type DemoProject = (typeof DEMO_PROJECTS)[number]
export const DEMO_RELEASES = ["v2.4.1", "v2.4.0"] as const
export const DEMO_SCALE_ISSUES = { smoke: 2, demo: 8, large: 24 } as const
export const DEMO_SCALE_MONITOR_CHECKS = { smoke: 4, demo: 8, large: 16 } as const
export type DemoEmail = (typeof DEMO_USERS)[number]["email"]
export type DemoTeamKey = (typeof DEMO_TEAMS)[number]["key"]
