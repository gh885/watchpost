import { Schema } from "effect"

export const MAX_FUTURE_SECONDS = 60
export const MAX_ENVIRONMENT_LENGTH = 64
export const MAX_EMAIL_LENGTH = 254
export const MAX_RELEASE_VERSION_LENGTH = 250

const EMAIL_PATTERN = /^[^\s@<>(),;:\\"[\]]+@[^\s@<>(),;:\\"[\]]+\.[^\s@<>(),;:\\"[\]]+$/u
const ENVIRONMENT_NAME_PATTERN = /^\S(?:[^\r\n]*\S)?$/u

export const EmailSchema = Schema.String.check(
  Schema.isMinLength(3),
  Schema.isMaxLength(MAX_EMAIL_LENGTH),
  Schema.isPattern(EMAIL_PATTERN),
).annotate({ identifier: "Email", title: "邮箱地址", description: "经过格式校验的邮箱地址" })
export const isEmail = Schema.is(EmailSchema)

export const EnvironmentNameSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MAX_ENVIRONMENT_LENGTH),
  Schema.isPattern(ENVIRONMENT_NAME_PATTERN),
).annotate({ identifier: "EnvironmentName", title: "环境名称", description: "部署环境标识" })
export const isEnvironmentName = Schema.is(EnvironmentNameSchema)
