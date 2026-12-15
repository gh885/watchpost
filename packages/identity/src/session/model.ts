import { Schema } from "effect"

export const SessionSchema = Schema.Struct({
  userId: Schema.String,
  email: Schema.String,
  activeOrganizationId: Schema.OptionFromNullOr(Schema.String),
})

export type Session = typeof SessionSchema.Type
