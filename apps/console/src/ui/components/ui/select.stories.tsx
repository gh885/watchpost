import preview from "../../../../.storybook/preview.tsx"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select.tsx"

const meta = preview.meta({
  component: Select,
  render: () => (
    <Select defaultValue="watchpost">
      <SelectTrigger className="w-56">
        <SelectValue placeholder="选择项目" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="watchpost">watchpost</SelectItem>
        <SelectItem value="relay">relay</SelectItem>
        <SelectItem value="api">api</SelectItem>
        <SelectItem value="eventstore">eventstore</SelectItem>
      </SelectContent>
    </Select>
  ),
})

export const Default = meta.story({})

export const Placeholder = meta.story({
  render: () => (
    <Select>
      <SelectTrigger className="w-56">
        <SelectValue placeholder="选择项目" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="watchpost">watchpost</SelectItem>
        <SelectItem value="relay">relay</SelectItem>
      </SelectContent>
    </Select>
  ),
})

export const Sizes = meta.story({
  render: () => (
    <div className="flex w-56 flex-col gap-2">
      <Select defaultValue="watchpost">
        <SelectTrigger size="sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="watchpost">watchpost</SelectItem>
        </SelectContent>
      </Select>
      <Select defaultValue="watchpost">
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="watchpost">watchpost</SelectItem>
        </SelectContent>
      </Select>
    </div>
  ),
})

export default meta
