import { AuditLogEntrySchema } from "@watchpost/audit"
import { OrganizationIdSchema } from "@watchpost/projects"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { STANDARD_ERRORS } from "../authorization.ts"
import { pageQueryFields, paginated } from "../schema/pagination.ts"

export const auditGroup = HttpApiGroup.make("audit").add(
  HttpApiEndpoint.get("listAuditLog", "/api/organizations/:organizationId/audit-log", {
    params: Schema.Struct({ organizationId: OrganizationIdSchema }),
    query: Schema.Struct({ ...pageQueryFields }),
    success: paginated("entries", AuditLogEntrySchema),
    error: STANDARD_ERRORS,
  }),
)
