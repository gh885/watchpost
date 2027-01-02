# 入站与队列

覆盖 relay 接入、入站队列（`@watchpost/inbox`）、入站写入管线（`@watchpost/ingest`）与 Worker 入站处理。外部协议细节见 [protocol.md](../protocol.md)、[filtering.md](../filtering.md)、[quota.md](../quota.md)。

## 队列结构

- 按物理特征拆三条入站工作队列：`ingest_error_inbox`（低延迟 error）、`ingest_transaction_inbox`（高吞吐 transaction）、`ingest_item_inbox`（`attachment`/`feedback`/`check_in`，附件正文走可空 `bytea`）；`error`/`transaction` 共用窄表 `ingest_dedup` 承担 `(project_id, event_id)` 去重。
- 载荷 `version` 不兼容变更须递增；缩短清理窗口前须确认去重需求。
- `complete` 直接删除队列表行，返回 `false` 表示租约已失效，调用方必须回滚/放弃且不写 `last_error`。

## 协议解析与归一化边界

- 协议容错与映射留在 `@watchpost/envelope`，归一化留给 relay 与 ingest（共享 `@watchpost/events` 的 `normalize`）；解析失败只返回 code/offset，用户文案留在 relay。
- 载荷 schema 从 `EventSchema.fields` 派生（默认非法即丢，需严格或改名才显式覆盖）；解帧保持字节级操作，不用 Schema。

## 入站快照

- 接收时间与项目配置快照在入口固化，重试不得以当前配置替换任务。项目是否启用不属于快照。
- 项目配置变更经项目领域入口递增 `configRevision`（见 [accounts.md](accounts.md)），保证任务快照与当前配置可区分。

## 符号化

- `EventManager` 承载跨领域事件与事务写入管线（符号化 → 归一化 → 归组/性能检测 → 同事务落盘），供 `worker` 与 `tools/demo` 共用；`save` 在符号化后再归一化一次（幂等）以同步符号化帧与 `raw`。
- 符号化不做独立服务、不做 release + url 兜底、后传产物不做读时懒算；匹配帧路径时 `debug_meta` 的 `code_file` 必须用与帧相同的 `normalizeFramePath` 规则（含 `projectRoot` 剥离），否则入口归一化后 `code_file` 失配；`EventManager` 进程内按 `(projectId, debugId)` 缓存已解析 sourcemap 与短 TTL 负缓存（`bundle_missing` 10s）。
- sourcemap 列号：SDK 从 1 起、sourcemap 从 0 起，查询减 1、写回加 1。

## 上报重放与清理

参考 Sentry `src/sentry/event_manager.py` 对重复事件的处理边界，但不采用 Snuba 按天去重、后写覆盖策略。入站去重记录必须覆盖两条事件队列中任务的完整生命周期，包括可重试的失败行。任务出队后仍按接收时间保留到去重窗口结束。

持久化以 `(project_id, event_id)` 为共享身份。错误索引、事务根 Span 任一存在时，重放不能再生成另一份业务事实；根 Span 冲突必须回滚整批子 Span。重放只能补缺失正文，不能覆盖已有内容或延长保留期。清理先删过期索引与 Span，再确认两类引用均不存在才删正文，避免清理过程中晚提交的任务留下空索引。

Worker `pruner.ts` 清理必须使用同一 cutoff。

硬删除对照 Sentry `src/sentry/deletions/defaults/group.py` 的索引与正文联动。PostgreSQL 在批次取满前先锁定候选，不能把并发删除造成的短批当成末批。按实际删掉的事件 ID，在同一事务的下一条语句中检查正文归属，这样才能看见等待索引锁期间刚提交的正文修复。仍有事务根引用的正文不能删除；入站去重窗口独立生效。

## 租约、坏行与 Worker 预算

对照 Sentry `src/sentry/consumers/dlq.py` 的单条隔离与全坏批次仍须推进的原则。单库不另建死信队列，入站和通知领取逐条核对载荷与队列归属，坏行凭有效租约转 `failed`，不影响同批合法任务。整批损坏时最多再领一批，随后交还轮询循环，避免无界扫描阻塞停机。

单库以数据库时钟和每次领取的唯一令牌判定所有权；入站和投递队列的成功、失败与耗尽都适用同一所有权条件，不能用事务开始时间代替结算时间（拨测结果另有归属约束，见 [monitors.md](monitors.md)）。

- 未知错误折 `Defect` 不重试；重试次数耗尽走 `exhaust`，保留最后真实错误。
- `IngestQueue.complete` / `IngestItemQueue.complete` 返回 `false` 时必须回滚业务写入并返回 `lease_lost`。
- Worker 从发起领取时开始计时，同批共享执行截止点，为数据库结算预留租期的 20%。预算不足不再启动外部调用；超时走正常重试策略。
- 外部投递仍是至少一次语义，不能从超时判断对端是否已处理，详见 [alerts.md](alerts.md)。

## 项目停用与队列

项目停用时以有效租约确认出队、不生成业务事实，与停用事务的互斥规则见 [accounts.md](accounts.md)。
