import { IconCheckmark } from "@sentry/icons/checkmark"
"use client"

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox"
import { cn } from "cn"

function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "peer relative flex size-4 shrink-0 items-center justify-center rounded-xs border border-border bg-debossed-neutral text-transparent shadow-debossed transition-colors outline-none group-has-disabled/field:opacity-50 group-has-[:focus-visible]/field-label:ring-0 group-has-[:focus-visible]/field-label:not-data-checked:border-border after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 aria-invalid:aria-checked:border-embossed-accent-chonk dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 data-checked:border-embossed-accent-chonk data-checked:bg-embossed-accent data-checked:text-embossed-accent-content data-checked:shadow-none data-indeterminate:border-embossed-accent-chonk data-indeterminate:bg-embossed-accent data-indeterminate:text-embossed-accent-content data-indeterminate:shadow-none data-indeterminate:before:absolute data-indeterminate:before:h-0.5 data-indeterminate:before:w-2 data-indeterminate:before:rounded-[1px] data-indeterminate:before:bg-current data-indeterminate:before:content-[''] [&[data-indeterminate]>[data-slot=checkbox-indicator]>svg]:hidden",
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current transition-none [&>svg]:size-3.5"
      >
        <IconCheckmark aria-hidden="true"
        />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
