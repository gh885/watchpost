import { createAccessControl } from "better-auth/plugins/access"
import {
  adminAc,
  defaultStatements,
  memberAc,
  ownerAc,
} from "better-auth/plugins/organization/access"

import { RESOURCE_STATEMENTS, roleResourceStatements } from "../permissions.ts"

export const orgAccess = createAccessControl({
  ...defaultStatements,
  member: [...defaultStatements.member, "read"],
  ...RESOURCE_STATEMENTS,
} as const)

const FULL_MEMBERS = ["create", "read", "update", "delete"] as const

export const orgRoles = {
  owner: orgAccess.newRole({
    ...ownerAc.statements,
    member: [...FULL_MEMBERS],
    ...roleResourceStatements("owner"),
  }),
  manager: orgAccess.newRole({
    ...ownerAc.statements,
    member: [...FULL_MEMBERS],
    organization: ["update"],
    ...roleResourceStatements("manager"),
  }),
  admin: orgAccess.newRole({
    ...adminAc.statements,
    invitation: ["cancel"],
    member: ["read", "delete"],
    ...roleResourceStatements("admin"),
  }),
  member: orgAccess.newRole({
    ...memberAc.statements,
    ...roleResourceStatements("member"),
  }),
  billing: orgAccess.newRole({}),
}
