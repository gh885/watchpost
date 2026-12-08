import preview from "../../../../.storybook/preview.tsx"
import { Switch } from "./switch.tsx"

const meta = preview.meta({
  component: Switch,
  args: {
    defaultChecked: true,
  },
})

export const States = meta.story({
  render: (args) => (
    <div className="flex items-center gap-4">
      <Switch {...args} id="on" />
      <Switch id="off" />
      <Switch disabled id="disabled" />
      <Switch size="sm" defaultChecked id="small" />
    </div>
  ),
})

export default meta
