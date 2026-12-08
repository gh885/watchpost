import preview from "../../../../.storybook/preview.tsx"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs.tsx"

const meta = preview.meta({
  component: Tabs,
  render: () => (
    <Tabs defaultValue="events" className="w-96">
      <TabsList>
        <TabsTrigger value="events">事件</TabsTrigger>
        <TabsTrigger value="tags">标签</TabsTrigger>
        <TabsTrigger value="settings">设置</TabsTrigger>
      </TabsList>
      <TabsContent value="events">
        <div className="pt-3 text-sm text-muted-foreground">事件列表内容。</div>
      </TabsContent>
      <TabsContent value="tags">
        <div className="pt-3 text-sm text-muted-foreground">标签内容。</div>
      </TabsContent>
      <TabsContent value="settings">
        <div className="pt-3 text-sm text-muted-foreground">设置内容。</div>
      </TabsContent>
    </Tabs>
  ),
})

export const Segmented = meta.story({})

export const Line = meta.story({
  render: () => (
    <Tabs defaultValue="events" className="w-96">
      <TabsList variant="line">
        <TabsTrigger value="events">事件</TabsTrigger>
        <TabsTrigger value="tags">标签</TabsTrigger>
      </TabsList>
      <TabsContent value="events">
        <div className="pt-3 text-sm text-muted-foreground">下划线样式。</div>
      </TabsContent>
      <TabsContent value="tags">
        <div className="pt-3 text-sm text-muted-foreground">标签内容。</div>
      </TabsContent>
    </Tabs>
  ),
})

export default meta
