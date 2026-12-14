import { Input } from "@/components/ui/input.tsx"

import { useFieldContext } from "./contexts.ts"
import { FieldShell } from "./field-parts.tsx"

export function TextField({
  label,
  description,
  className,
  onChange,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "id" | "value" | "onBlur"> & {
  readonly label?: string | undefined
  readonly description?: string | undefined
}) {
  const field = useFieldContext<string>()
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid

  return (
    <FieldShell
      id={field.name}
      label={label}
      description={description}
      errors={field.state.meta.errors}
      invalid={invalid}
    >
      <Input
        id={field.name}
        name={field.name}
        className={className}
        value={field.state.value}
        aria-invalid={invalid}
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
