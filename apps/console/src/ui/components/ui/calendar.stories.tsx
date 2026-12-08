import { useState } from "react"

import preview from "../../../../.storybook/preview.tsx"
import { Calendar } from "./calendar.tsx"

function CalendarDemo() {
  const [date, setDate] = useState<Date | undefined>(new Date(2026, 11, 8))

  return <Calendar mode="single" selected={date} onSelect={setDate} />
}

const meta = preview.meta({
  component: Calendar,
})

export const Single = meta.story({
  render: () => <CalendarDemo />,
})

export default meta
