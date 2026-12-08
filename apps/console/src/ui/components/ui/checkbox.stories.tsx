import { useState } from "react"

import preview from "../../../../.storybook/preview.tsx"
import { Checkbox } from "./checkbox.tsx"
import { Field, FieldDescription, FieldLabel } from "./field.tsx"
import { Switch } from "./switch.tsx"

function CheckboxStatesDemo() {
  const [checked, setChecked] = useState(true)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Checkbox checked={checked} onCheckedChange={setChecked} id="notify" />
        <label htmlFor="notify" className="text-sm">
          有新事件时通知我
        </label>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id="off" />
        <label htmlFor="off" className="text-sm">
          未选中
        </label>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox disabled id="disabled" />
        <label htmlFor="disabled" className="text-sm text-muted-foreground">
          禁用
        </label>
      </div>
    </div>
  )
}

function SwitchInFieldDemo() {
  return (
    <Field orientation="horizontal" className="w-80">
      <Switch defaultChecked id="auto" />
      <div className="flex flex-col gap-1">
        <FieldLabel htmlFor="auto">自动归组</FieldLabel>
        <FieldDescription>按 fingerprint 合并相似事件。</FieldDescription>
      </div>
    </Field>
  )
}

const meta = preview.meta({
  component: Checkbox,
})

export const CheckboxStates = meta.story({
  render: () => <CheckboxStatesDemo />,
})

export const InField = meta.story({
  render: () => <SwitchInFieldDemo />,
})

export default meta
