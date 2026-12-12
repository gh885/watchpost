import { createAccessControl } from "better-auth/plugins/access"
import {
  adminAc,
  defaultStatements,
  memberAc,
  ownerAc,
} from "better-auth/plugins/organization/access"

const statement = {
  ...defaultStatements,
  member: [...defaultStatements.member, "read"],
  project: ["create", "read", "update", "delete"],
  issue: ["read", "write"],
  alert: ["read", "write"],
} as const

export const orgAccess = createAccessControl(statement)

export const ORG_ROLE_VALUES = ["owner", "manager", "admin", "member", "billing"] as const

export const orgRoles = {
  owner: orgAccess.newRole({
    ...ownerAc.statements,
    member: ["create", "read", "update", "delete"],
    project: ["create", "read", "update", "delete"],
    issue: ["read", "write"],
    alert: ["read", "write"],
  }),
  manager: orgAccess.newRole({
    ...ownerAc.statements,
    member: ["create", "read", "update", "delete"],
    organization: ["update"],
    project: ["create", "read", "update", "delete"],
    issue: ["read", "write"],
    alert: ["read", "write"],
  }),
  admin: orgAccess.newRole({
    ...adminAc.statements,
    invitation: ["cancel"],
    member: ["read", "delete"],
    project: ["create", "read", "update", "delete"],
    issue: ["read", "write"],
    alert: ["read", "write"],
  }),
  member: orgAccess.newRole({
    ...memberAc.statements,
    project: ["read"],
    issue: ["read", "write"],
    alert: ["read"],
  }),
  billing: orgAccess.newRole({}),
}
