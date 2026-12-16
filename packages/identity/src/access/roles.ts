import { createAccessControl } from "better-auth/plugins/access"
import {
  adminAc,
  defaultStatements,
  memberAc,
  ownerAc,
} from "better-auth/plugins/organization/access"

const FULL_ACCESS = {
  project: ["create", "read", "update", "delete"],
  issue: ["read", "write"],
  alert: ["read", "write"],
} as const

export const orgAccess = createAccessControl({
  ...defaultStatements,
  member: [...defaultStatements.member, "read"],
  ...FULL_ACCESS,
} as const)

const FULL_MEMBERS = ["create", "read", "update", "delete"] as const

export const orgRoles = {
  owner: orgAccess.newRole({
    ...ownerAc.statements,
    member: [...FULL_MEMBERS],
    ...FULL_ACCESS,
  }),
  manager: orgAccess.newRole({
    ...ownerAc.statements,
    member: [...FULL_MEMBERS],
    organization: ["update"],
    ...FULL_ACCESS,
  }),
  admin: orgAccess.newRole({
    ...adminAc.statements,
    invitation: ["cancel"],
    member: ["read", "delete"],
    ...FULL_ACCESS,
  }),
  member: orgAccess.newRole({
    ...memberAc.statements,
    project: ["read"],
    issue: ["read", "write"],
    alert: ["read"],
  }),
  billing: orgAccess.newRole({}),
}
