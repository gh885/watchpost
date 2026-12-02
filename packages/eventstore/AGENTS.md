# packages/eventstore

事件持久化边界，唯一允许 import 数据库驱动的领域包。存原始事件、按项目读回：`payload jsonb` 是唯一真相，其余列只是为查询提升的副本。不做归组，不存 `eventtypes` 派生的 title 与 location（纯函数随时重算），不知道 HTTP、队列、Issue 的存在。

按后端分目录：`src/eventstore.ts` 只有契约与 `StoreError`，`src/postgres/` 是唯一后端（`schema.ts` 是 DDL 唯一真相与行解码，`events.ts` 一个操作一个函数，`layer.ts` 装配）。新增后端不改契约，新增查询落在对应后端的 `events.ts`。

- 插入用 `on conflict do nothing returning`：返回空行就是 `Duplicate`。重复上报是常态，但要让调用方的事务回滚，否则 Issue 计数会多算一次。
- `insert` 收一个 `issueId`：事件属于哪个 Issue 由调用方算好，这里不碰归组。
- 运行期失败返回 `StoreError`，由 consumer 记日志。连接由 `@watchpost/postgres` 提供，这里不自建：写操作要落在调用方的事务里。
- 读回解不出是 `Corrupt`，不降级成半个事件。
- `drizzle/` 是生成物；改表只动 `src/postgres/schema.ts`，迁移用 `drizzle-kit generate --output json`；迁移记录表是 `__drizzle_migrations_events`，与 `issues` 包分开。
