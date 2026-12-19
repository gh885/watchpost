import { Switch } from "@/components/ui/switch.tsx"

import { FieldShell, useFieldMeta } from "./field-parts.tsx"

export function SwitchField({
  label,
  description,
  disabled,
  fieldClassName,
  onCheckedChange,
}: {
  readonly label: string
  readonly description?: string
  readonly disabled?: boolean
  readonly fieldClassName?: string
  readonly onCheckedChange?: (checked: boolean) => void
}) {
  const { field, meta } = useFieldMeta<boolean>(description !== undefined)

  return (
    <FieldShell
      meta={meta}
      label={label}
      orientation="horizontal"
      {...(description === undefined ? {} : { description })}
      {...(fieldClassName === undefined ? {} : { className: fieldClassName })}
    >
      <Switch
        id={meta.inputId}
        name={field.name}
        checked={field.state.value}
        disabled={disabled}
        aria-invalid={meta.invalid}
        aria-describedby={meta.describedBy}
        onBlur={field.handleBlur}
        onCheckedChange={(checked) => {
          field.handleChange(checked)
          onCheckedChange?.(checked)
        }}
      />
    </FieldShell>
  )
}
