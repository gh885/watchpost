import { assert, describe, it } from "@effect/vitest"
import {
  MAX_ALERT_RULE_NAME_LENGTH,
  MAX_ALERT_THROTTLE_SECONDS,
  MAX_ENVIRONMENT_LENGTH,
  firstSchemaIssueMessage,
} from "@watchpost/contract"
import { Option, Result, Schema } from "effect"

import {
  alertEnvironmentSchema,
  alertRuleNameSchema,
  alertThresholdSchema,
  alertThrottleSchema,
  alertWindowSchema,
  buildAlertRulePayload,
} from "#/domains/alerts/validation.ts"
import {
  alertEmailsFieldSchema,
  alertWebhookSchema,
  isValidOptionalWebhookUrl,
} from "#/shared/alert-actions.ts"

const errorOf = (schema: Schema.ConstraintDecoder<unknown>, value: unknown): string | undefined => {
  const result = Schema.decodeUnknownResult(schema)(value)
  return Result.isFailure(result) ? firstSchemaIssueMessage(result.failure.issue) : undefined
}

describe("报警规则表单校验与载荷构造", () => {
  it("规则名校验覆盖空白、合法与超长边界", () => {
    assert.strictEqual(errorOf(alertRuleNameSchema, "   "), "nameRequired")
    assert.strictEqual(errorOf(alertRuleNameSchema, "  high error rate  "), undefined)
    assert.strictEqual(
      errorOf(alertRuleNameSchema, "a".repeat(MAX_ALERT_RULE_NAME_LENGTH)),
      undefined,
    )
    assert.strictEqual(
      errorOf(alertRuleNameSchema, "a".repeat(MAX_ALERT_RULE_NAME_LENGTH + 1)),
      "nameTooLong",
    )
  })

  it("阈值、窗口与静默时间校验符合契约边界", () => {
    assert.strictEqual(errorOf(alertThresholdSchema, "0"), undefined)
    assert.strictEqual(errorOf(alertThresholdSchema, "-1"), "nonNegativeInteger")
    assert.strictEqual(errorOf(alertThresholdSchema, "1.5"), "nonNegativeInteger")

    assert.strictEqual(errorOf(alertWindowSchema, "0"), "positiveInteger")
    assert.strictEqual(errorOf(alertWindowSchema, "60"), undefined)

    assert.strictEqual(errorOf(alertThrottleSchema, "0"), undefined)
    assert.strictEqual(errorOf(alertThrottleSchema, String(MAX_ALERT_THROTTLE_SECONDS)), undefined)
    assert.strictEqual(
      errorOf(alertThrottleSchema, String(MAX_ALERT_THROTTLE_SECONDS + 1)),
      "throttleRange",
    )
    assert.strictEqual(errorOf(alertThrottleSchema, "-5"), "throttleRange")
  })

  it("Webhook URL 允许留空，非空时只接受合法 http/https 地址", () => {
    assert.isTrue(isValidOptionalWebhookUrl(""))
    assert.isTrue(isValidOptionalWebhookUrl("   "))
    assert.isTrue(isValidOptionalWebhookUrl("https://hooks.example.com/alerts"))
    assert.isTrue(isValidOptionalWebhookUrl("http://alerts.example.com:8080/hook"))

    assert.strictEqual(errorOf(alertWebhookSchema, "ftp://example.com/hook"), "webhookInvalid")
    assert.strictEqual(errorOf(alertWebhookSchema, "javascript:alert(1)"), "webhookInvalid")
    assert.strictEqual(errorOf(alertWebhookSchema, "https://example.com/a b"), "webhookInvalid")
    assert.strictEqual(errorOf(alertWebhookSchema, "not-a-url"), "webhookInvalid")
  })

  it("buildAlertRulePayload 正确裁剪并拒绝非法输入", () => {
    assert.strictEqual(errorOf(alertEnvironmentSchema, ""), undefined)
    assert.strictEqual(errorOf(alertEnvironmentSchema, "  production  "), undefined)
    assert.strictEqual(
      errorOf(alertEnvironmentSchema, "e".repeat(MAX_ENVIRONMENT_LENGTH + 1)),
      "environmentTooLong",
    )
    assert.strictEqual(errorOf(alertEnvironmentSchema, "prod\nstaging"), "environmentInvalid")
    assert.strictEqual(
      errorOf(alertEmailsFieldSchema(false), "ops@example.com, oncall@example.com"),
      undefined,
    )
    assert.strictEqual(errorOf(alertEmailsFieldSchema(false), "bad-email"), "emailInvalid")

    assert.deepStrictEqual(
      buildAlertRulePayload({
        name: "  Spike  ",
        environment: "  production  ",
        type: "event_frequency",
        threshold: "10",
        windowSeconds: "300",
        throttleSeconds: "60",
        webhook: "  https://hooks.example.com/notify  ",
        emails: "oncall@example.com, ops@example.com, ONCALL@example.com",
        enabled: true,
      }),
      {
        name: "Spike",
        environment: Option.some("production"),
        condition: { type: "event_frequency", threshold: 10, window_seconds: 300 },
        throttleSeconds: 60,
        enabled: true,
        actions: [
          { type: "webhook", url: "https://hooks.example.com/notify" },
          { type: "email", to: "oncall@example.com" },
          { type: "email", to: "ops@example.com" },
        ],
      },
    )

    assert.deepStrictEqual(
      buildAlertRulePayload({
        name: "New issue",
        environment: "   ",
        type: "new_issue",
        threshold: "invalid",
        windowSeconds: "0",
        throttleSeconds: "0",
        webhook: "   ",
        emails: "   ",
        enabled: false,
      }),
      {
        name: "New issue",
        environment: Option.none(),
        condition: { type: "new_issue" },
        throttleSeconds: 0,
        enabled: false,
        actions: [],
      },
    )

    assert.isUndefined(
      buildAlertRulePayload({
        name: "Bad hook",
        environment: "",
        type: "regression",
        threshold: "1",
        windowSeconds: "60",
        throttleSeconds: "60",
        webhook: "ftp://hooks.example.com",
        emails: "",
        enabled: true,
      }),
    )

    assert.isUndefined(
      buildAlertRulePayload({
        name: "Bad throttle",
        environment: "",
        type: "new_issue",
        threshold: "1",
        windowSeconds: "60",
        throttleSeconds: String(MAX_ALERT_THROTTLE_SECONDS + 1),
        webhook: "",
        emails: "",
        enabled: true,
      }),
    )
  })
})
