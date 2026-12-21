export const REDACTED_TEXT = "[Filtered]"

const SENSITIVE_COOKIE_NAMES = [
  "sentrysid",
  "sudo",
  "su",
  "session",
  "__session",
  "sessionid",
  "user_session",
  "symfony",
  "phpsessid",
  "fasthttpsessionid",
  "mysession",
  "irissessionid",
  "_vercel_jwt",
  "connect.sid",
  "JSESSIONID",
  "ASP.NET_SessionId",
  "laravel_session",
  "csrf",
  "xsrf",
  "_xsrf",
  "_csrf",
  "csrf-token",
  "csrf_token",
  "xsrf-token",
  "xsrf_token",
  "fastcsrf",
  "_iris_csrf",
] as const

const cookieAlternatives = SENSITIVE_COOKIE_NAMES.map((name) => name.replaceAll(".", "\\.")).join(
  "|",
)

export const SENSITIVE_COOKIE_PAIR_REGEX = new RegExp(
  String.raw`\b(?:${cookieAlternatives})(?:__\d+)?=([^;]+)`,
  "gi",
)
export const SENSITIVE_COOKIE_KEY_REGEX = new RegExp(`^(?:${cookieAlternatives})$`, "i")
export const SENSITIVE_KEY_REGEX =
  /password|secret|passwd|api[-_]?key|apikey|auth|credentials|mysql_pwd|private[-_]?key|token|^otp$|^two[-_]?factor$/i
export const COOKIE_KEY_REGEX = /cookie/i
export const BEARER_TOKEN_REGEX = /\b(Bearer\s+)[^\s]+/gi
export const JWT_REGEX = /\beyJ[\w-]+\.(?:eyJ[\w-]*|e30)\.[\w-]*/g
export const CREDITCARD_REGEX = /\b\d(?:[-\s]?\d){12,18}\b/g
export const IBAN_REGEX = /\b[A-Za-z]{2}\d{2}[A-Za-z0-9]{11,30}\b/g
export const PEM_BEGIN_REGEX = /-----BEGIN[A-Z ]+(?:PRIVATE|PUBLIC) KEY-----[\t ]*\r?\n?/g
export const PEM_END_REGEX = /\r?\n?-----END[A-Z ]+(?:PRIVATE|PUBLIC) KEY-----/g
export const URL_AUTH_REGEX = /\b((?:[a-z0-9+-]{1,32}:)?\/\/[a-zA-Z0-9%_.-]+:)[a-zA-Z0-9%_.-]+@/gi
export const USERPATH_REGEX =
  /(?:(?:\b(?:[a-zA-Z]:[\\/])?(?:users|home|documents and settings|(?<![^/\\\s])[^/\\\s]+[/\\]profiles)[\\/])|(?:\/home\/|\/users\/))[^/\\\r\n]+/gi
export const US_SSN_REGEX = /\b[0-9]{3}-[0-9]{2}-[0-9]{4}\b/g
