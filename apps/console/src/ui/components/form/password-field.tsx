import { IconHide } from "@sentry/icons/hide"
import { IconShow } from "@sentry/icons/show"
import { useState } from "react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group.tsx"

import { useFieldContext } from "./contexts.ts"
import { FieldShell } from "./field-parts.tsx"

export function PasswordField({
  label,
  description,
  showLabel,
  hideLabel,
  onChange,
  ...props
}: Omit<React.ComponentProps<typeof InputGroupInput>, "id" | "value" | "onBlur" | "type"> & {
  readonly label?: string | undefined
  readonly description?: string | undefined
  readonly showLabel: string
  readonly hideLabel: string
}) {
  const field = useFieldContext<string>()
  const [visible, setVisible] = useState(false)
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid

  return (
    <FieldShell
      id={field.name}
      label={label}
      description={description}
      errors={field.state.meta.errors}
      invalid={invalid}
    >
      <InputGroup>
        <InputGroupInput
          id={field.name}
          name={field.name}
          type={visible ? "text" : "password"}
          value={field.state.value}
          aria-invalid={invalid}
          onBlur={field.handleBlur}
          onChange={(event) => {
            field.handleChange(event.target.value)
            onChange?.(event)
          }}
          {...props}
        />
        {field.state.value === "" ? null : (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              type="button"
              aria-label={visible ? hideLabel : showLabel}
              onClick={() => {
                setVisible((current) => !current)
              }}
            >
              {visible ? <IconHide aria-hidden="true" /> : <IconShow aria-hidden="true" />}
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
    </FieldShell>
  )
}
