# @watchpost/eventstore

事件的 PostgreSQL 落库与读回。职责、目录约定与取舍见 [AGENTS.md](AGENTS.md)。

```bash
DATABASE_URL=postgres://watchpost:watchpost@localhost:5432/watchpost vp run db:migrate
```

- `vp run eventstore#db:generate`：改完 `src/postgres/schema.ts` 后生成迁移。
- `vp run eventstore#db:migrate`：执行 `drizzle/` 下的迁移。
