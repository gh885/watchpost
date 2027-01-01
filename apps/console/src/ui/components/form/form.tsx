import {
  createFormHook,
  revalidateLogic,
  type FormAsyncValidateOrFn,
  type FormOptions,
  type FormValidateOrFn,
} from "@tanstack/react-form"
import { ErrorReporter } from "effect"
import type { ComponentProps, ComponentType, ReactNode } from "react"

import { fieldContext, formContext } from "./contexts.ts"
import { FieldControl } from "./field-parts.tsx"
import { PasswordField } from "./password-field.tsx"
import { SelectField } from "./select-field.tsx"
import { SubmitButton } from "./submit-button.tsx"
import { SwitchField } from "./switch-field.tsx"
import { TextField } from "./text-field.tsx"
import { TextareaField } from "./textarea-field.tsx"

const defaultValidationLogic = revalidateLogic({
  mode: "submit",
  modeAfterSubmission: "change",
})

const { useAppForm: useBaseAppForm, withFieldGroup } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: {
    TextField,
    TextareaField,
    PasswordField,
    SelectField,
    SwitchField,
    FieldControl,
  },
  formComponents: { SubmitButton },
})

export { withFieldGroup }

export function useAppForm<
  TFormData,
  TOnMount extends undefined | FormValidateOrFn<TFormData>,
  TOnChange extends undefined | FormValidateOrFn<TFormData>,
  TOnChangeAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnBlur extends undefined | FormValidateOrFn<TFormData>,
  TOnBlurAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnSubmit extends undefined | FormValidateOrFn<TFormData>,
  TOnSubmitAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnDynamic extends undefined | FormValidateOrFn<TFormData>,
  TOnDynamicAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnServer extends undefined | FormAsyncValidateOrFn<TFormData>,
  TSubmitMeta,
>(
  options: FormOptions<
    TFormData,
    TOnMount,
    TOnChange,
    TOnChangeAsync,
    TOnBlur,
    TOnBlurAsync,
    TOnSubmit,
    TOnSubmitAsync,
    TOnDynamic,
    TOnDynamicAsync,
    TOnServer,
    TSubmitMeta
  >,
) {
  return useBaseAppForm({
    validationLogic: defaultValidationLogic,
    ...options,
  })
}

export function AppForm({
  form,
  children,
  onSubmit,
  ...props
}: Omit<ComponentProps<"form">, "noValidate"> & {
  readonly form: {
    readonly AppForm: ComponentType<{ readonly children?: ReactNode }>
    readonly handleSubmit: () => Promise<void>
  }
}) {
  const handleFormSubmit: NonNullable<ComponentProps<"form">["onSubmit"]> = (event) => {
    event.preventDefault()
    event.stopPropagation()
    onSubmit?.(event)
    const formElement = event.currentTarget
    void form.handleSubmit().then(
      () =>
        requestAnimationFrame(() => {
          formElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
        }),
      (error: unknown) => {
        if (!ErrorReporter.isIgnored(error)) globalThis.reportError(error)
      },
    )
  }

  return (
    <form.AppForm>
      <form noValidate onSubmit={handleFormSubmit} {...props}>
        {children}
      </form>
    </form.AppForm>
  )
}
