import { epochSeconds } from "@watchpost/postgres"
import { createInsertSchema, createUpdateSchema } from "drizzle-orm/effect-schema"
import { Schema } from "effect"

import { AlertActionSchema } from "../channel/model.ts"
import { AlertConditionSchema, AlertRuleNameSchema, AlertThrottleSecondsSchema } from "./model.ts"
import { alertHits, alertRuleStates, alertRules } from "./tables.ts"

const ruleFields = {
  environment: Schema.optionalKey(Schema.OptionFromNullOr(Schema.String)),
  throttleSeconds: Schema.optionalKey(AlertThrottleSecondsSchema),
  actions: Schema.optionalKey(Schema.Array(AlertActionSchema)),
}

export const encodeRuleInsert = Schema.encodeEffect(
  createInsertSchema(alertRules, {
    ...ruleFields,
    name: AlertRuleNameSchema,
    condition: AlertConditionSchema,
  }),
)

export const encodeRuleUpdate = Schema.encodeEffect(
  createUpdateSchema(alertRules, {
    ...ruleFields,
    name: Schema.optionalKey(AlertRuleNameSchema),
    condition: Schema.optionalKey(AlertConditionSchema),
  }),
)

export const encodeHitInsert = Schema.encodeEffect(
  createInsertSchema(alertHits, {
    condition: AlertConditionSchema,
    firedAt: Schema.optionalKey(epochSeconds),
  }),
)

export const encodeRuleStateInsert = Schema.encodeEffect(
  createInsertSchema(alertRuleStates, {
    lastFiredAt: epochSeconds,
    updatedAt: Schema.optionalKey(epochSeconds),
  }),
)
