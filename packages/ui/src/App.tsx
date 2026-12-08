import { IconAdd } from "@sentry/icons/add"
import { IconBug } from "@sentry/icons/bug"
import { IconCheckmark } from "@sentry/icons/checkmark"
import { IconChevron } from "@sentry/icons/chevron"
import { IconClock } from "@sentry/icons/clock"
import { IconDelete } from "@sentry/icons/delete"
import { IconEllipsis } from "@sentry/icons/ellipsis"
import { IconWarning } from "@sentry/icons/warning"
import { IconGraphLine } from "@sentry/icons/graphLine"
import { IconIssues } from "@sentry/icons/issues"
import { IconSearch } from "@sentry/icons/search"
import { IconSettings } from "@sentry/icons/settings"
import { useState } from "react"
import { toast } from "sonner"

import { useTheme } from "@/components/theme-provider.tsx"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

const issues = [
  {
    id: "WATCH-1024",
    title: "TypeError: cannot read property 'id' of undefined",
    count: 128,
    level: "error",
  },
  {
    id: "WATCH-1023",
    title: "Unhandled promise rejection in relay ingestion",
    count: 41,
    level: "error",
  },
  { id: "WATCH-1019", title: "Slow query on eventstore insert", count: 12, level: "warning" },
  { id: "WATCH-1011", title: "Missing envelope header user-agent", count: 7, level: "info" },
] as const

const levelVariant = {
  error: "destructive",
  warning: "outline",
  info: "secondary",
} as const

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-border-secondary pt-6">
      <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h2>
      {children}
    </section>
  )
}

function App() {
  const { theme, setTheme } = useTheme()
  const [spacing, setSpacing] = useState(["md"])
  const [checked, setChecked] = useState(false)

  return (
    <div className="min-h-svh bg-surface">
      <header className="sticky top-0 z-10 flex h-12 items-center justify-between border-b border-border bg-background px-4">
        <div className="flex items-center gap-2">
          <IconBug aria-hidden="true" className="size-4 text-accent" />
          <span className="font-medium">Watchpost</span>
          <Badge variant="secondary">beta</Badge>
        </div>
        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label="搜索" />}>
              <IconSearch aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent>搜索</TooltipContent>
          </Tooltip>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setTheme(theme === "dark" ? "light" : "dark")
            }}
          >
            {theme === "dark" ? "浅色" : "深色"}
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={() => {
              toast.success("已创建新的 Issue")
            }}
          >
            <IconAdd aria-hidden="true" />
            新建
          </Button>
        </div>
      </header>

      <div className="flex">
        <aside className="hidden w-56 shrink-0 flex-col gap-1 border-r border-border bg-sidebar p-2 md:flex">
          {[
            { label: "Issues", icon: IconBug, active: true },
            { label: "Performance", icon: IconGraphLine },
            { label: "历史", icon: IconClock },
            { label: "设置", icon: IconSettings },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              className={`flex h-8 items-center gap-2 rounded-md px-2 text-sm ${
                item.active === true
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-muted-foreground hover:bg-hover hover:text-foreground"
              }`}
            >
              <item.icon className="size-4" />
              {item.label}
            </button>
          ))}
        </aside>

        <main className="flex min-w-0 flex-1 flex-col gap-6 p-4 md:p-6">
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-medium">组件预览</h1>
            <p className="text-sm text-muted-foreground">
              shadcn 组件 + Sentry Scraps token，深浅色由 data-color-scheme 驱动。
            </p>
          </div>

          <Section title="按钮">
            <div className="flex flex-wrap items-center gap-2">
              <Button>默认</Button>
              <Button variant="secondary">次要</Button>
              <Button variant="outline">描边</Button>
              <Button variant="ghost">幽灵</Button>
              <Button variant="destructive">删除</Button>
              <Button variant="link">链接</Button>
              <Button disabled>禁用</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="xs">xs</Button>
              <Button size="sm">sm</Button>
              <Button size="default">default</Button>
              <Button size="lg">lg</Button>
              <Button size="icon-sm" aria-label="更多">
                <IconEllipsis aria-hidden="true" />
              </Button>
            </div>
          </Section>

          <Section title="表单">
            <div className="grid gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="name">Issue 名称</FieldLabel>
                <Input id="name" placeholder="例如 TypeError: xxx is undefined" />
                <FieldDescription>展示在 Issue 列表里的标题。</FieldDescription>
              </Field>
              <Field data-invalid>
                <FieldLabel htmlFor="token">DSN</FieldLabel>
                <Input id="token" defaultValue="https://" aria-invalid />
                <FieldError>DSN 格式不正确</FieldError>
              </Field>
              <Field>
                <FieldLabel>项目</FieldLabel>
                <Select defaultValue="watchpost">
                  <SelectTrigger>
                    <SelectValue placeholder="选择项目" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="watchpost">watchpost</SelectItem>
                    <SelectItem value="relay">relay</SelectItem>
                    <SelectItem value="api">api</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>密度</FieldLabel>
                <ToggleGroup
                  value={spacing}
                  onValueChange={(value) => {
                    setSpacing(value)
                  }}
                >
                  <ToggleGroupItem value="sm">紧凑</ToggleGroupItem>
                  <ToggleGroupItem value="md">标准</ToggleGroupItem>
                  <ToggleGroupItem value="lg">宽松</ToggleGroupItem>
                </ToggleGroup>
              </Field>
              <Field className="md:col-span-2">
                <FieldLabel htmlFor="note">备注</FieldLabel>
                <Textarea id="note" placeholder="忽略说明、修复计划…" />
              </Field>
              <Field orientation="horizontal">
                <Checkbox checked={checked} onCheckedChange={setChecked} id="notify" />
                <FieldLabel htmlFor="notify">有新事件时通知我</FieldLabel>
              </Field>
              <Field orientation="horizontal">
                <Switch defaultChecked id="auto" />
                <FieldLabel htmlFor="auto">自动归组</FieldLabel>
              </Field>
            </div>
          </Section>

          <Section title="提示">
            <div className="grid gap-2 lg:grid-cols-2">
              <Alert>
                <IconWarning aria-hidden="true" />
                <AlertTitle>默认提示</AlertTitle>
                <AlertDescription>用 content-secondary 承载说明文字。</AlertDescription>
              </Alert>
              <Alert variant="info">
                <IconWarning aria-hidden="true" />
                <AlertTitle>信息</AlertTitle>
                <AlertDescription>重试次数已达上限。</AlertDescription>
              </Alert>
              <Alert variant="success">
                <IconCheckmark aria-hidden="true" />
                <AlertTitle>成功</AlertTitle>
                <AlertDescription>事件已写入 eventstore。</AlertDescription>
              </Alert>
              <Alert variant="warning">
                <IconWarning aria-hidden="true" />
                <AlertTitle>警告</AlertTitle>
                <AlertDescription>该 Issue 已被静音 7 天。</AlertDescription>
              </Alert>
              <Alert variant="destructive">
                <IconWarning aria-hidden="true" />
                <AlertTitle>失败</AlertTitle>
                <AlertDescription>relay 返回 429。</AlertDescription>
              </Alert>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>muted</Badge>
              <Badge variant="secondary">info</Badge>
              <Badge variant="destructive">error</Badge>
              <Badge variant="outline">outline</Badge>
              <Badge variant="link">link</Badge>
            </div>
          </Section>

          <Section title="表格与卡片">
            <Card>
              <CardHeader>
                <CardTitle>Issues</CardTitle>
                <CardDescription>最近 24 小时</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-28">ID</TableHead>
                      <TableHead>标题</TableHead>
                      <TableHead className="w-20 text-right">事件</TableHead>
                      <TableHead className="w-24" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {issues.map((issue) => (
                      <TableRow key={issue.id}>
                        <TableCell className="font-mono text-xs">
                          <span className="text-muted-foreground">{issue.id}</span>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Badge variant={levelVariant[issue.level]}>{issue.level}</Badge>
                            <span className="truncate">{issue.title}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{issue.count}</TableCell>
                        <TableCell className="text-right">
                          <Button variant="link" size="sm">
                            查看
                            <IconChevron aria-hidden="true" direction="right" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
              <CardFooter className="justify-between text-xs">
                <span className="text-muted-foreground">共 4 条</span>
                <Button variant="ghost" size="xs">
                  查看全部
                </Button>
              </CardFooter>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>空状态</CardTitle>
              </CardHeader>
              <CardContent>
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <IconIssues aria-hidden="true" />
                    </EmptyMedia>
                    <EmptyTitle>还没有事件</EmptyTitle>
                    <EmptyDescription>接入 SDK 后，事件会出现在这里。</EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button size="sm">查看接入文档</Button>
                  </EmptyContent>
                </Empty>
              </CardContent>
            </Card>
          </Section>

          <Section title="浮层">
            <div className="flex flex-wrap items-center gap-2">
              <Dialog>
                <DialogTrigger render={<Button variant="outline" />}>打开对话框</DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>忽略 Issue</DialogTitle>
                    <DialogDescription>忽略后不会再有新事件进入列表。</DialogDescription>
                  </DialogHeader>
                  <Field>
                    <FieldLabel htmlFor="until">忽略至</FieldLabel>
                    <Input id="until" placeholder="2026-12-31" />
                  </Field>
                  <DialogFooter showCloseButton>
                    <Button>确认忽略</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>

              <Sheet>
                <SheetTrigger render={<Button variant="outline" />}>打开抽屉</SheetTrigger>
                <SheetContent side="right">
                  <SheetHeader>
                    <SheetTitle>事件详情</SheetTitle>
                  </SheetHeader>
                  <div className="flex flex-col gap-2 px-4 text-sm">
                    <span className="font-mono text-xs text-muted-foreground">
                      event_id: 7c1f…9a2b
                    </span>
                    <p>TypeError: cannot read property &apos;id&apos; of undefined</p>
                  </div>
                </SheetContent>
              </Sheet>

              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" />}>
                  操作
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem>
                    <IconCheckmark aria-hidden="true" />
                    标记已解决
                  </DropdownMenuItem>
                  <DropdownMenuItem>
                    <IconClock aria-hidden="true" />
                    静音 1 小时
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive">
                    <IconDelete aria-hidden="true" />
                    删除
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Popover>
                <PopoverTrigger render={<Button variant="outline" />}>筛选</PopoverTrigger>
                <PopoverContent>
                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-medium">按级别筛选</span>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant="destructive">error</Badge>
                      <Badge variant="outline">warning</Badge>
                      <Badge variant="secondary">info</Badge>
                    </div>
                  </div>
                </PopoverContent>
              </Popover>

              <Button
                variant="outline"
                onClick={() => {
                  toast("后台同步中", { description: "预计 30 秒完成" })
                }}
              >
                触发 Toast
              </Button>
            </div>
          </Section>

          <Section title="标签页与加载">
            <Tabs defaultValue="events">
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

            <Tabs defaultValue="events">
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

            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <Spinner />
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 w-20" />
            </div>
          </Section>
        </main>
      </div>
    </div>
  )
}

export default App
