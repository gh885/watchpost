import preview from "../../../../.storybook/preview.tsx"
import { Badge } from "./badge.tsx"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table.tsx"

const rows = [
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

const meta = preview.meta({
  component: Table,
  render: () => (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-28">ID</TableHead>
          <TableHead>标题</TableHead>
          <TableHead className="w-20 text-right">事件</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="font-mono text-xs">
              <span className="text-muted-foreground">{row.id}</span>
            </TableCell>
            <TableCell>
              <div className="flex items-center gap-2">
                <Badge variant={row.level === "error" ? "destructive" : "outline"}>
                  {row.level}
                </Badge>
                <span>{row.title}</span>
              </div>
            </TableCell>
            <TableCell className="text-right tabular-nums">{row.count}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  ),
})

export const Default = meta.story({})

export const Empty = meta.story({
  render: () => (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>ID</TableHead>
          <TableHead>标题</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell colSpan={2}>
            <div className="py-12 text-center text-sm text-muted-foreground">没有匹配的事件</div>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  ),
})

export default meta
