import { useState } from "react"

import preview from "../../../../.storybook/preview.tsx"
import { ToggleGroup, ToggleGroupItem } from "./toggle-group.tsx"

function DensityDemo() {
  const [value, setValue] = useState(["md"])

  return (
    <ToggleGroup
      value={value}
      onValueChange={(next) => {
        setValue(next)
      }}
    >
      <ToggleGroupItem value="sm">紧凑</ToggleGroupItem>
      <ToggleGroupItem value="md">标准</ToggleGroupItem>
      <ToggleGroupItem value="lg">宽松</ToggleGroupItem>
    </ToggleGroup>
  )
}

function ViewModeDemo() {
  const [value, setValue] = useState(["list"])

  return (
    <ToggleGroup
      value={value}
      onValueChange={(next) => {
        setValue(next)
      }}
    >
      <ToggleGroupItem value="list" aria-label="列表">
        ≡
      </ToggleGroupItem>
      <ToggleGroupItem value="grid" aria-label="网格">
        ⊞
      </ToggleGroupItem>
    </ToggleGroup>
  )
}

const meta = preview.meta({
  component: ToggleGroup,
})

export const Segmented = meta.story({
  render: () => <DensityDemo />,
})

export const WithIcons = meta.story({
  render: () => <ViewModeDemo />,
})

export default meta
