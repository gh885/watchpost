import { IconCircleDashed } from "@sentry/icons/circleDashed"
import { cn } from "cn"

function Spinner({ className, ...props }: React.ComponentProps<typeof IconCircleDashed>) {
  return (
    <IconCircleDashed data-slot="spinner" role="status" aria-label="Loading" className={cn("size-4 animate-spin", className)} {...props} />
  )
}

export { Spinner }
