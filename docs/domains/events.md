# 事件、存储与性能查询

覆盖事件模型与归一化（`@watchpost/events`）、事件存储（`@watchpost/eventstore`）、Trace（`@watchpost/traces`）与时间序列统计。

## 事件模型与归一化

- `raw` 是原文真相，`event` 是用于归组、描述与索引的 typed 投影；归一化按子键合并 `raw` 不重建对象，事件模型不混入 Issue 状态或处理标记。
- `raw.version`（`RAW_EVENT_VERSION`）只追加带默认值的可选字段，不改已存字段语义；改归组规则必须升级 `GROUPING_STRATEGY`，否则会错误复用历史 `group_hashes`。
- 脱敏对照 Sentry Relay `relay-pii/src/convert.rs`（`@common:filter`）：刻意不脱敏 `debug_meta`、`User-Agent`、`message`、`exception.values[].value`，默认保留邮箱与 IP，归组用未脱敏原文；规则留模块常量不配置化（改规则会改变已存数据语义）。
- `normalize` 中 `raw` 裁剪在脱敏前按逻辑长度执行（`REDACTED_TEXT` 计 1 单位且整块不拆分），保证二次调用幂等且抗深层嵌套；`ingress` 上下文（时钟漂移与 IP/UA 推断）仅在 Relay 入站传入，worker 再归一化传 `Option.none()`。

## 入站事实与检测证据

性能问题的检测证据与原始 check-in 配置属于入站事实词汇，不依附问题存储或监控归一化；共用模型不得导致检测、协议解析与领域存储互相依赖。原始 schedule unit 保持宽字符串，合法性与默认值由监控领域归一化。参考 Sentry `src/sentry/issues/issue_occurrence.py`、`src/sentry/monitors/types.py`；不沿用 Django 实体、整数 GroupType 注册或 Kafka 传输模型。

## 事件存储

- `event_node.data` 解码必须向后兼容（缺 `version` 或新字段按默认值读出，禁止把历史正文折成 `Corrupt`）；单事件正文缺失必须返回 `NotFound`，不降级为仅索引列。
- `prune` 必须同 cutoff 先删 `events` 再删 `event_node`，避免列表可见却打不开。
- 新增事件筛选必须进入 `EventFilters` 并由 `search-conditions.ts` 统一应用，避免 `list` 与 `selectIssueEvent` 漂移。
- 硬删除、重放与保留的联动见 [issues.md](issues.md) 与 [ingest.md](ingest.md)。

## Trace

- 性能问题检测对照 Sentry `issue_detection/detectors/`，Trace 列表与聚合对照 Sentry `organization_traces.py` / `organization_trace.py`；以强类型 Postgres 实时查询替代 SnQL/EAP 采样。
- 时间范围严格遵守 `[start, end)`，不做 Sentry 的 `skip-recent` 截断。
- `spans` 与 `event_node` 必须同事务去重且同 cutoff 清理（过期后 trace 仅剩错误）。

### Trace 分页

参考 Sentry `src/sentry/api/endpoints/organization_traces.py` 的候选 Trace 分页，不引入 EAP 采样。先在筛选项目中选取 Trace，再在可读项目范围补齐 Span 与错误；同一响应共用只读快照。偏移上限约束的是页起点，不裁掉合法页内的数据；没有合法的下一页起点时不返回续页偏移。事务事件并列时用完整的项目内标识打破平局。

## 时间序列统计

参考 Sentry `src/sentry/snuba/metrics/query.py` 对时间范围和粒度的联合校验。这里按 PostgreSQL `date_bin` 的 Unix 纪元对齐，首尾不满整桶也占一个点；超限明确拒绝，不向下取整或截断尾部。用量源数据按分钟预聚合，以分钟桶起点归属窗口，只支持整分钟倍数的粒度。

事务概览、Web Vitals 和序列共用一个只读快照。吞吐率的分母是当前桶和查询窗口的交集时长；不完整标记只提示边界和上报延迟，不补齐未查询的时间。
