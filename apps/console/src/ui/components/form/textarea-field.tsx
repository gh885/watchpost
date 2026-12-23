import type * as React from "react"

import { Textarea } from "@/components/ui/textarea.tsx"

import { FieldShell, useFieldMeta } from "./field-parts.tsx"

export function TextareaField({
  label,
  description,
  fieldClassName,
  onChange,
  ...props
}: Omit<React.ComponentProps<typeof Textarea>, "id" | "value" | "onBlur"> & {
  readonly label?: string | undefined
  readonly description?: string | undefined
  readonly fieldClassName?: string | undefined
}) {
  const { field, meta } = useFieldMeta<string>(description !== undefined)

  return (
    <FieldShell meta={meta} label={label} description={description} className={fieldClassName}>
      <Textarea
        id={meta.inputId}
        name={field.name}
        value={field.state.value}
        aria-invalid={meta.invalid}
        aria-describedby={meta.describedBy}
        onBlur={field.handleBlur}
        onChange={(event) => {
          field.handleChange(event.target.value)
          onChange?.(event)
        }}
        {...props}
      />
    </FieldShell>
  )
}
