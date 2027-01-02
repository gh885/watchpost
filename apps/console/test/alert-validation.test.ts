import { assert, describe, it } from "@effect/vitest"
import {
  MAX_ALERT_RULE_NAME_LENGTH,
  MAX_ALERT_THROTTLE_SECONDS,
  MAX_ENVIRONMENT_LENGTH,
  firstSchemaIssueMessage,
} from "@watchpost/contract"
import { Option, Result, Schema } from "effect"

import { alertEmailsFieldSchema, alertWebhookSchema } from "#/domains/alerts/alert-actions.ts"
import {
  alertEnvironmentSchema,
  alertRuleNameSchema,
  alertThresholdSchema,
  alertThrottleSchema,
  alertWindowSchema,
  buildAlertRulePayload,
  type AlertRuleFormValues,
} from "#/domains/alerts/validation.ts"

const errorOf = (schema: Schema.ConstraintDecoder<unknown>, value: unknown): string | undefined => {
  const result = Schema.decodeUnknownResult(schema)(value)
  return Result.isFailure(result) ? firstSchemaIssueMessage(result.failure.issue) : undefined
}

describe("告警规则表单字段校验", () => {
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

  it("频率阈值接受零，拒绝负数与非整数", () => {
    assert.strictEqual(errorOf(alertThresholdSchema, "0"), undefined)
    assert.strictEqual(errorOf(alertThresholdSchema, "-1"), "nonNegativeInteger")
    assert.strictEqual(errorOf(alertThresholdSchema, "1.5"), "nonNegativeInteger")
  })

  it("频率窗口必须为正整数", () => {
    assert.strictEqual(errorOf(alertWindowSchema, "0"), "positiveInteger")
    assert.strictEqual(errorOf(alertWindowSchema, "60"), undefined)
  })

  it("静默时间接受零与上限，拒绝负数与超过上限", () => {
    assert.strictEqual(errorOf(alertThrottleSchema, "0"), undefined)
    assert.strictEqual(errorOf(alertThrottleSchema, String(MAX_ALERT_THROTTLE_SECONDS)), undefined)
    assert.strictEqual(
      errorOf(alertThrottleSchema, String(MAX_ALERT_THROTTLE_SECONDS + 1)),
      "throttleRange",
    )
    assert.strictEqual(errorOf(alertThrottleSchema, "-5"), "throttleRange")
  })

  it("Webhook URL 允许留空，非空时只接受合法 http/https 地址", () => {
    assert.strictEqual(errorOf(alertWebhookSchema, ""), undefined)
    assert.strictEqual(errorOf(alertWebhookSchema, "   "), undefined)
    assert.strictEqual(errorOf(alertWebhookSchema, "https://hooks.example.com/alerts"), undefined)
    assert.strictEqual(
      errorOf(alertWebhookSchema, "http://alerts.example.com:8080/hook"),
      undefined,
    )

    assert.strictEqual(errorOf(alertWebhookSchema, "ftp://example.com/hook"), "webhookInvalid")
    assert.strictEqual(errorOf(alertWebhookSchema, "javascript:alert(1)"), "webhookInvalid")
    assert.strictEqual(errorOf(alertWebhookSchema, "https://example.com/a b"), "webhookInvalid")
    assert.strictEqual(errorOf(alertWebhookSchema, "not-a-url"), "webhookInvalid")
  })

  it("环境允许留空并裁剪首尾空白，拒绝超长与换行", () => {
    assert.strictEqual(errorOf(alertEnvironmentSchema, ""), undefined)
    assert.strictEqual(errorOf(alertEnvironmentSchema, "  production  "), undefined)
    assert.strictEqual(
      errorOf(alertEnvironmentSchema, "e".repeat(MAX_ENVIRONMENT_LENGTH + 1)),
      "environmentTooLong",
    )
    assert.strictEqual(errorOf(alertEnvironmentSchema, "prod\nstaging"), "environmentInvalid")
  })

  it("邮箱列表接受多个合法地址，拒绝非法邮箱", () => {
    assert.strictEqual(
      errorOf(alertEmailsFieldSchema, "ops@example.com, oncall@example.com"),
      undefined,
    )
    assert.strictEqual(errorOf(alertEmailsFieldSchema, "bad-email"), "emailInvalid")
  })
})

const validDraft: AlertRuleFormValues = {
  name: "Spike",
  environment: "production",
  type: "event_frequency",
  threshold: "10",
  windowSeconds: "300",
  throttleSeconds: "60",
  webhook: "https://hooks.example.com/notify",
  emails: "oncall@example.com, ops@example.com",
  enabled: true,
}

const expectPayloadError = (
  overrides: Partial<AlertRuleFormValues>,
  field: string,
  errorKey: string,
) => {
  let thrown: unknown
  try {
    buildAlertRulePayload({ ...validDraft, ...overrides })
  } catch (error) {
    thrown = error
  }
  assert.instanceOf(thrown, Error)
  assert.include(thrown.message, errorKey)
  assert.include(thrown.message, `["${field}"]`)
}

describe("buildAlertRulePayload 载荷构造", () => {
  it("频率规则裁剪文本、转换整数，并按顺序生成 Webhook 与去重邮箱动作", () => {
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
  })

  it("new_issue 不校验频率字段，空白环境与动作转为缺失且保留停用状态", () => {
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
  })

  it("非法 Webhook 导致载荷构造失败", () => {
    expectPayloadError(
      { name: "Bad hook", type: "regression", webhook: "ftp://hooks.example.com", emails: "" },
      "webhook",
      "webhookInvalid",
    )
  })

  it("静默时间超过上限导致载荷构造失败", () => {
    expectPayloadError(
      {
        name: "Bad throttle",
        type: "new_issue",
        throttleSeconds: String(MAX_ALERT_THROTTLE_SECONDS + 1),
        webhook: "",
        emails: "",
      },
      "throttleSeconds",
      "throttleRange",
    )
  })
})
