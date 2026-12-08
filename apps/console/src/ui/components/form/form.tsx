import { createFormHook } from "@tanstack/react-form"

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
