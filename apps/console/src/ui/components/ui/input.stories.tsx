import preview from "../../../../.storybook/preview.tsx"
import { Field, FieldDescription, FieldError, FieldLabel } from "./field.tsx"
import { Input } from "./input.tsx"

const meta = preview.meta({
  component: Input,
  args: {
    placeholder: "例如 TypeError: xxx is undefined",
  },
})

export const Default = meta.story({
  render: (args) => <Input {...args} className="w-80" />,
})

export const States = meta.story({
  render: (args) => (
    <div className="flex w-80 flex-col gap-3">
      <Input {...args} />
      <Input {...args} defaultValue="https://" aria-invalid />
      <Input {...args} disabled placeholder="禁用" />
      <Field>
        <FieldLabel htmlFor="dsn">DSN</FieldLabel>
        <Input {...args} id="dsn" aria-invalid />
        <FieldDescription>
          事件上报地址，格式为 https://&lt;key&gt;@host/&lt;project&gt;
        </FieldDescription>
        <FieldError>DSN 格式不正确</FieldError>
      </Field>
    </div>
  ),
})

export default meta
