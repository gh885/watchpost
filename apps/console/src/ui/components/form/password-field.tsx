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
  fieldClassName,
  onChange,
  ...props
}: Omit<React.ComponentProps<typeof InputGroupInput>, "id" | "value" | "onBlur" | "type"> & {
  readonly label?: string
  readonly description?: string
  readonly showLabel: string
  readonly hideLabel: string
  readonly fieldClassName?: string
}) {
  const { field, meta, inputProps } = useTextFieldBinding(onChange, description !== undefined)
  const [visible, setVisible] = useState(false)

  return (
    <FieldShell
      meta={meta}
      {...(label === undefined ? {} : { label })}
      {...(description === undefined ? {} : { description })}
      {...(fieldClassName === undefined ? {} : { className: fieldClassName })}
    >
      <InputGroup>
        <InputGroupInput type={visible ? "text" : "password"} {...inputProps} {...props} />
        {field.state.value === "" ? null : (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              type="button"
              aria-pressed={visible}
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
