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
  readonly description?: string | undefined
  readonly disabled?: boolean | undefined
  readonly fieldClassName?: string | undefined
  readonly onCheckedChange?: (checked: boolean) => void
}) {
  const { field, meta } = useFieldMeta<boolean>(description !== undefined)

  return (
    <FieldShell
      meta={meta}
      label={label}
      orientation="horizontal"
      description={description}
      className={fieldClassName}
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
