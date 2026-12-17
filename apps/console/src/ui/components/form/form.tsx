import { createFormHook } from "@tanstack/react-form"
import type { SyntheticEvent } from "react"

import { fieldContext, formContext } from "./contexts.ts"
import { PasswordField } from "./password-field.tsx"
import { SubmitButton } from "./submit-button.tsx"
import { TextField } from "./text-field.tsx"

export const { useAppForm, withForm } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: { TextField, PasswordField },
  formComponents: { SubmitButton },
})

export function submitFormWithFocus(
  event: SyntheticEvent<HTMLFormElement>,
  handleSubmit: () => Promise<void>,
) {
  event.preventDefault()
  event.stopPropagation()
  const formElement = event.currentTarget
  void (async () => {
    await handleSubmit()
    requestAnimationFrame(() => {
      formElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    })
  })()
}
