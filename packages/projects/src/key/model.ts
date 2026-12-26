import { Schema } from "effect"

import { ProjectIdSchema } from "../project/model.ts"

const optionalString = Schema.OptionFromNullOr(Schema.String)

export const PublicKeySchema = Schema.String.check(
  Schema.isPattern(/^[0-9a-f]{32}$/u),
  Schema.isMaxLength(32),
)

export const ProjectKeySchema = Schema.Struct({
  publicKey: PublicKeySchema,
  projectId: ProjectIdSchema,
  name: optionalString,
  enabled: Schema.Boolean,
  createdAt: Schema.Finite.check(Schema.isGreaterThan(0)),
  dsn: Schema.String,
}).annotate({ identifier: "ProjectKey", title: "项目密钥", description: "项目的入站 DSN 公钥" })
export type ProjectKey = typeof ProjectKeySchema.Type

export const dsnOf = (
  ingestUrl: string,
  key: Pick<ProjectKey, "projectId" | "publicKey">,
): string => {
  const url = new URL(ingestUrl)
  const path = url.pathname.replace(/\/+$/u, "")
  return `${url.protocol}//${key.publicKey}@${url.host}${path}/${key.projectId}`
}
