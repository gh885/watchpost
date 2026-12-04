import { IconCircleCheckmark } from "@sentry/icons/circleCheckmark"
import { IconCircleDashed } from "@sentry/icons/circleDashed"
import { IconFatal } from "@sentry/icons/fatal"
import { IconInfo } from "@sentry/icons/info"
import { IconWarning } from "@sentry/icons/warning"
import { Toaster as Sonner, type ToasterProps } from "sonner"

import { useTheme } from "@/components/theme-provider.tsx"

function Toaster({ ...props }: ToasterProps) {
  const { theme } = useTheme()

  return (
    <Sonner
      theme={theme}
      className="toaster group"
      icons={{
        success: <IconCircleCheckmark aria-hidden="true" className="size-4" />,
        info: <IconInfo aria-hidden="true" className="size-4" />,
        warning: <IconWarning aria-hidden="true" className="size-4" />,
        error: <IconFatal aria-hidden="true" className="size-4" />,
        loading: <IconCircleDashed aria-hidden="true" className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--scraps-background-overlay)",
          "--normal-text": "var(--scraps-content-primary)",
          "--normal-border": "var(--scraps-border-primary)",
          "--border-radius": "var(--scraps-radius-lg)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
