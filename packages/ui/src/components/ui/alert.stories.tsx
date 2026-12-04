import { IconCircleCheckmark } from "@sentry/icons/circleCheckmark"
import { IconExclamation } from "@sentry/icons/exclamation"
import { IconInfo } from "@sentry/icons/info"
import { IconWarning } from "@sentry/icons/warning"

import preview from "../../../.storybook/preview.tsx"
import { Alert, AlertDescription, AlertTitle } from "./alert.tsx"

const meta = preview.meta({
  component: Alert,
  args: {
    variant: "default",
  },
})

export const Variants = meta.story({
  render: (args) => (
    <div className="flex max-w-xl flex-col gap-2">
      <Alert {...args}>
        <IconExclamation aria-hidden="true" />
        <AlertTitle>默认提示</AlertTitle>
        <AlertDescription>用 content-secondary 承载说明文字。</AlertDescription>
      </Alert>
      <Alert {...args} variant="info">
        <IconInfo aria-hidden="true" />
        <AlertTitle>信息</AlertTitle>
        <AlertDescription>重试次数已达上限。</AlertDescription>
      </Alert>
      <Alert {...args} variant="success">
        <IconCircleCheckmark aria-hidden="true" />
        <AlertTitle>成功</AlertTitle>
        <AlertDescription>事件已写入 eventstore。</AlertDescription>
      </Alert>
      <Alert {...args} variant="warning">
        <IconWarning aria-hidden="true" />
        <AlertTitle>警告</AlertTitle>
        <AlertDescription>该 Issue 已被静音 7 天。</AlertDescription>
      </Alert>
      <Alert {...args} variant="destructive">
        <IconExclamation aria-hidden="true" />
        <AlertTitle>失败</AlertTitle>
        <AlertDescription>relay 返回 429。</AlertDescription>
      </Alert>
    </div>
  ),
})

export const TitleOnly = meta.story({
  render: (args) => (
    <Alert {...args} variant="warning">
      <IconWarning aria-hidden="true" />
      <AlertTitle>配额即将用尽</AlertTitle>
    </Alert>
  ),
})

export default meta
