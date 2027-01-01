import type { SmtpConfig } from "@watchpost/runtime"
import { Context, Effect, Layer, Option, Predicate, Redacted, Schema } from "effect"
import { createTransport } from "nodemailer"
import { isPermanentResponseCode } from "nodemailer/lib/errors"

import type { DeliveryExecution } from "../queue/delivery-lifecycle.ts"

const SMTP_TIMEOUT_MS = 10_000

class SmtpDeliveryError extends Schema.TaggedError<
  SmtpDeliveryError,
  { readonly brand: unique symbol }
>()("SmtpDeliveryError", {
  code: Schema.OptionFromNullOr(Schema.Int),
  cause: Schema.Unknown,
}) {}

const smtpResponseCode = (cause: unknown): Option.Option<number> => {
  if (!Predicate.isObject(cause) || !("responseCode" in cause)) return Option.none()
  const value = cause.responseCode
  return Predicate.isNumber(value) && Number.isInteger(value) ? Option.some(value) : Option.none()
}

export type EmailMessage = {
  readonly deliveryId: string
  readonly to: string
  readonly subject: string
  readonly text: string
}

export class EmailSender extends Context.Service<
  EmailSender,
  {
    readonly consoleUrl: string
    readonly send: (message: EmailMessage) => Effect.Effect<DeliveryExecution<void, string>>
  }
>()("watchpost/worker/EmailSender") {}

const makeTransporter = (config: SmtpConfig) =>
  createTransport({
    pool: true,
    host: config.host,
    port: config.port,
    secure: config.secure,
    connectionTimeout: SMTP_TIMEOUT_MS,
    greetingTimeout: SMTP_TIMEOUT_MS,
    socketTimeout: SMTP_TIMEOUT_MS,
    ...(Option.isSome(config.user) && Option.isSome(config.password)
      ? {
          auth: {
            user: config.user.value,
            pass: Redacted.value(config.password.value),
          },
        }
      : {}),
  })

export const smtpEmailSenderLayer = (options: {
  readonly smtp: Option.Option<SmtpConfig>
  readonly consoleUrl: string
}) =>
  Layer.effect(
    EmailSender,
    Effect.gen(function* () {
      const configured = yield* Option.match(options.smtp, {
        onNone: () => Effect.succeedNone,
        onSome: (config) =>
          Effect.acquireRelease(
            Effect.sync(() => ({ config, transporter: makeTransporter(config) })),
            ({ transporter }) =>
              Effect.sync(() => {
                transporter.close()
              }),
          ).pipe(Effect.asSome),
      })

      return EmailSender.of({
        consoleUrl: options.consoleUrl,
        send: Effect.fn("notification.email")(function* (message) {
          if (Option.isNone(configured)) {
            yield* Effect.logWarning("SMTP 未配置，跳过邮件投递", {
              delivery: message.deliveryId,
              to: message.to,
            })
            return {
              kind: "failed",
              failure: "smtp_unconfigured",
              retryable: false,
            } as const
          }
          const { config, transporter } = configured.value
          return yield* Effect.tryPromise({
            try: (signal) =>
              transporter.sendMail({
                from: config.from,
                to: message.to,
                subject: message.subject,
                text: message.text,
                headers: { "X-Watchpost-Delivery": message.deliveryId },
                signal,
              }),
            catch: (cause) =>
              new SmtpDeliveryError({
                code: smtpResponseCode(cause),
                cause,
              }),
          }).pipe(
            Effect.as<DeliveryExecution<void, string>>({ kind: "succeeded", value: undefined }),
            Effect.catchTag("SmtpDeliveryError", (error) => {
              if (Option.isSome(error.code)) {
                const code = error.code.value
                const failure = `smtp_${code}`
                const retryable = !isPermanentResponseCode(code)
                return Effect.logWarning("邮件投递被 SMTP 拒绝", {
                  delivery: message.deliveryId,
                  to: message.to,
                  reason: failure,
                }).pipe(
                  Effect.as<DeliveryExecution<void, string>>({
                    kind: "failed",
                    failure,
                    retryable,
                  }),
                )
              }
              return Effect.logError("邮件投递异常", error.cause).pipe(
                Effect.as<DeliveryExecution<void, string>>({
                  kind: "failed",
                  failure: "transport_failure",
                  retryable: true,
                }),
              )
            }),
          )
        }),
      })
    }),
  )
