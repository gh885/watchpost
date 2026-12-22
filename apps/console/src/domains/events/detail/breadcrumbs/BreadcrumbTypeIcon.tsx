import { IconCode } from "@sentry/icons/code"
import { IconCursorArrow } from "@sentry/icons/cursorArrow"
import { IconFire } from "@sentry/icons/fire"
import { IconFix } from "@sentry/icons/fix"
import { IconInfo } from "@sentry/icons/info"
import { IconLocation } from "@sentry/icons/location"
import { IconMobile } from "@sentry/icons/mobile"
import { IconRefresh } from "@sentry/icons/refresh"
import { IconSort } from "@sentry/icons/sort"
import { IconSpan } from "@sentry/icons/span"
import { IconStack } from "@sentry/icons/stack"
import { IconUser } from "@sentry/icons/user"
import { IconWarning } from "@sentry/icons/warning"
import { IconWifi } from "@sentry/icons/wifi"

export function TypeIcon({ type }: { readonly type: string }) {
  switch (type) {
    case "user":
      return <IconUser size="xs" aria-hidden="true" />
    case "ui":
      return <IconCursorArrow size="xs" aria-hidden="true" />
    case "navigation":
      return <IconLocation size="xs" aria-hidden="true" />
    case "debug":
      return <IconFix size="xs" aria-hidden="true" />
    case "info":
      return <IconInfo size="xs" aria-hidden="true" />
    case "error":
      return <IconFire size="xs" aria-hidden="true" />
    case "http":
      return <IconSort size="xs" rotated aria-hidden="true" />
    case "warning":
      return <IconWarning size="xs" aria-hidden="true" />
    case "query":
      return <IconStack size="xs" aria-hidden="true" />
    case "system":
    case "device":
      return <IconMobile size="xs" aria-hidden="true" />
    case "session":
      return <IconRefresh size="xs" aria-hidden="true" />
    case "transaction":
      return <IconSpan size="xs" aria-hidden="true" />
    case "network":
    case "connectivity":
      return <IconWifi size="xs" aria-hidden="true" />
    default:
      return <IconCode size="xs" aria-hidden="true" />
  }
}
