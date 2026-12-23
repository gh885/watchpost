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

export const SENSITIVE_COOKIE_PAIR_PATTERN = new RegExp(
  String.raw`\b(?:${cookieAlternatives})(?:__\d+)?=([^;]+)`,
  "giu",
)
export const SENSITIVE_COOKIE_KEY_PATTERN = new RegExp(`^(?:${cookieAlternatives})$`, "iu")
export const SENSITIVE_KEY_PATTERN =
  /password|secret|passwd|api[-_]?key|apikey|auth|credentials|mysql_pwd|private[-_]?key|token|^otp$|^two[-_]?factor$/iu
export const COOKIE_KEY_PATTERN = /cookie/iu
export const BEARER_TOKEN_PATTERN = /\b(Bearer\s+)[^\s]+/giu
export const JWT_PATTERN = /\beyJ[\w-]+\.(?:eyJ[\w-]*|e30)\.[\w-]*/gu
export const CREDITCARD_PATTERN = /\b\d(?:[-\s]?\d){12,18}\b/gu
export const IBAN_PATTERN = /\b[A-Za-z]{2}\d{2}[A-Za-z0-9]{11,30}\b/gu
export const createPemPatterns = () => ({
  begin: /-----BEGIN[A-Z ]+(?:PRIVATE|PUBLIC) KEY-----[\t ]*\r?\n?/gu,
  end: /\r?\n?-----END[A-Z ]+(?:PRIVATE|PUBLIC) KEY-----/gu,
})
export const URL_AUTH_PATTERN =
  /\b((?:[a-z0-9+-]{1,32}:)?\/\/[a-zA-Z0-9%_.-]+:)[a-zA-Z0-9%_.-]+@/giu
export const USERPATH_PATTERN =
  /(?:(?:\b(?:[a-zA-Z]:[\\/])?(?:users|home|documents and settings|(?<![^/\\\s])[^/\\\s]+[/\\]profiles)[\\/])|(?:\/home\/|\/users\/))[^/\\\r\n]+/giu
export const US_SSN_PATTERN = /\b[0-9]{3}-[0-9]{2}-[0-9]{4}\b/gu
