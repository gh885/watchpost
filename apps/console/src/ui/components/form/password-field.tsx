import { IconHide } from "@sentry/icons/hide"
import { IconShow } from "@sentry/icons/show"
import { useState } from "react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group.tsx"

import { FieldShell, useTextFieldBinding } from "./field-parts.tsx"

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
  const { field, invalid, normalizedErrors, descriptionId, errorId, inputProps } =
    useTextFieldBinding(onChange, description !== undefined)
  const [visible, setVisible] = useState(false)

  return (
    <FieldShell
      id={field.name}
      label={label}
      description={description}
      descriptionId={descriptionId}
      errors={normalizedErrors}
      errorId={errorId}
      invalid={invalid}
    >
      <InputGroup>
        <InputGroupInput type={visible ? "text" : "password"} {...inputProps} {...props} />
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
