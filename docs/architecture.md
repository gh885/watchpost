# 架构

Monorepo 按 Sentry 的词汇组织：接入与领域模型在 `packages/`，进程与装配在 `apps/`。包边界按「谁依赖谁、谁能独立演替」划分，不按流程阶段划分。

## 链路

```text
Sentry SDK
  → apps/relay            鉴权、解压、请求体上限与响应
  → packages/envelope     Envelope 解析并映射为内部 Event
  → packages/eventstream  insert
  → consumer              一个事务里调用下面几个
      packages/ingest     归一化：路径、文本、帧与消息
      packages/grouping   算 fingerprint
      packages/issues     Issue 计数与状态
      packages/eventstore 事件落库
      packages/postgres   连接与事务
```

读路径：PostgreSQL → `apps/api`（issues / events）→ 前端（未建）

## 现有包

| 包                     | 职责                                                          | Sentry 对应               |
| ---------------------- | ------------------------------------------------------------- | ------------------------- |
| `apps/relay`           | HTTP 入口：鉴权、请求体上限、状态码；把事件写入 `EventStream` | relay                     |
| `apps/api`             | 读接口：Issue 列表与最近事件                                  | —                         |
| `apps/website`         | 项目主页                                                      | —                         |
| `packages/envelope`    | Envelope wire format 解析；Envelope → Event 映射              | relay 的 `relay-envelope` |
| `packages/interfaces`  | 内部 Event 的字段词汇表                                       | `sentry/interfaces`       |
| `packages/eventstream` | `EventStream.insert` 契约与 in-memory 实现                    | `sentry/eventstream`      |
| `packages/eventtypes`  | 按事件类型派生标题与位置，纯函数                              | `sentry/eventtypes`       |
| `packages/ingest`      | 事件归一化，唯一改数据的地方                                  | `sentry/ingest`           |
| `packages/grouping`    | 算 Issue 的 fingerprint，纯函数                               | `sentry/grouping`         |
| `packages/issues`      | Issue 聚合、状态与查询                                        | `sentry/issues`           |
| `packages/postgres`    | 唯一的连接持有者与事务边界                                    | —                         |
| `packages/eventstore`  | 事件落库与读取，`payload jsonb` 为唯一真相                    | `sentry/eventstore`       |
| `packages/ui`          | shadcn 组件与 Scraps token；Tailwind 变量指向 `--scraps-*`    | `static/packages/scraps`  |

## 待建

| 包                  | 触发条件                          | Sentry 对应       |
| ------------------- | --------------------------------- | ----------------- |
| `packages/ingest`   | 需要真正的 consumer：过滤、规范化 | `sentry/ingest`   |
| `packages/grouping` | 需要 fingerprint 归组             | `sentry/grouping` |
| `apps/worker`       | consumer 需要独立进程             | —                 |

## 约定

- 依赖方向单向：`apps/*` → `packages/*`。领域包不 import 应用，也不 import HTTP、队列驱动或数据库；`eventstore` 是唯一例外，它就是持久化边界。
- wire format 与内部 Event 分离：`interfaces` 只描述内部事件，字段名沿用 Sentry；协议变更只影响 `envelope` 与 `relay`。
- 错误分层：可预期失败用 `Schema.TaggedError`，状态码与用户可见文案只在 relay 的响应边界集中映射，领域包只给错误码；缺陷交给 `NodeRuntime.runMain`。
