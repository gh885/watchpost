import preview from "../../../../.storybook/preview.tsx"
import { Button } from "./button.tsx"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "./card.tsx"

const meta = preview.meta({
  component: Card,
  render: () => (
    <Card className="w-96">
      <CardHeader>
        <CardTitle>事件配额</CardTitle>
        <CardDescription>本月已用 82%</CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        配额用尽后事件会被丢弃，请提前升级或调整采样率。
      </CardContent>
      <CardFooter>
        <div className="ml-auto flex gap-2">
          <Button variant="ghost">稍后</Button>
          <Button>升级</Button>
        </div>
      </CardFooter>
    </Card>
  ),
})

export const Default = meta.story({})

export const Small = meta.story({
  render: () => (
    <Card size="sm" className="w-72">
      <CardHeader>
        <CardTitle>relay</CardTitle>
        <CardDescription>2 分钟前有上报</CardDescription>
      </CardHeader>
    </Card>
  ),
})

export default meta
