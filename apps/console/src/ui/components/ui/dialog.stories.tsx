import preview from "../../../../.storybook/preview.tsx"
import { Button } from "./button.tsx"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./dialog.tsx"

const meta = preview.meta({
  component: Dialog,
})

export const Default = meta.story({
  render: () => (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>打开对话框</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>保存视图</DialogTitle>
          <DialogDescription>将当前筛选条件保存为团队共享视图。</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" size="sm">
            取消
          </Button>
          <Button size="sm">保存</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
})

export default meta
