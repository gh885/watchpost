import { cn } from "cn"
import type { ReactNode } from "react"

import { ScrollContainer } from "@/components/scroll/scroll-container.tsx"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card.tsx"
import { Separator } from "@/components/ui/separator.tsx"

export function SettingsCard({
  title,
  description,
  action,
  footer,
  children,
}: {
  readonly title: string
  readonly description?: ReactNode
  readonly action?: ReactNode
  readonly footer?: ReactNode
  readonly children: ReactNode
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-sans text-xs leading-none font-medium uppercase">
          {title}
        </CardTitle>
        {description === undefined ? null : <CardDescription>{description}</CardDescription>}
        {action === undefined ? null : (
          <CardAction>
            <div className="flex items-center gap-2">{action}</div>
          </CardAction>
        )}
      </CardHeader>
      <Separator />
      <CardContent className="px-0">{children}</CardContent>
      {footer === undefined ? null : <CardFooter className="justify-end">{footer}</CardFooter>}
    </Card>
  )
}

export function SettingsRow({
  label,
  description,
  children,
  className,
}: {
  readonly label: ReactNode
  readonly description?: ReactNode
  readonly children?: ReactNode
  readonly className?: string
}) {
  return (
    <div className={cn("console-settings-row", className)}>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="text-sm leading-tight text-foreground">{label}</div>
        {description === undefined ? null : (
          <div className="text-xs leading-tight text-muted-foreground">{description}</div>
        )}
      </div>
      {children === undefined ? null : (
        <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
      )}
    </div>
  )
}

export function SettingsToolbar({
  children,
  actions,
}: {
  readonly children?: ReactNode
  readonly actions?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      {children === undefined ? null : (
        <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
      )}
      {actions === undefined ? null : (
        <div className="flex flex-none items-center gap-2">{actions}</div>
      )}
    </div>
  )
}

export function SettingsPage({
  children,
  width = "wide",
}: {
  readonly children: ReactNode
  readonly width?: "wide" | "narrow"
}) {
  return (
    <ScrollContainer>
      <div
        className={cn("mx-auto flex w-full flex-col gap-4", width === "narrow" ? "max-w-2xl" : "")}
      >
        {children}
      </div>
    </ScrollContainer>
  )
}
