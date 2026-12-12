# 接入协议

协议参考 [Envelopes](https://develop.sentry.dev/sdk/foundations/envelopes/) 与 [Authentication](https://develop.sentry.dev/sdk/foundations/transport/authentication/)。

## 端点与鉴权

- 上报：`POST /api/:projectId/envelope/`；探活：`GET /health`。
- `sentry_key` 从查询参数与 `X-Sentry-Auth` 合并读取，请求头优先；必须属于路径中的启用项目，且 key 本身启用。
- `sentry_version` 可省略，提供时必须为 `7`。Envelope 头 `dsn` 不作为鉴权来源。
- 忽略 `content-type`，支持 gzip；解压后请求体上限默认 `1 MiB`，不依赖 `content-length`。

## 解帧

按 `\n` 解帧，支持显式 length 和单行隐式载荷。JSON 接受末尾 `\r`，显式长度载荷后必须为 `\n` 或结束。

未知 item 正常解帧后忽略；其结构损坏仍会导致整包失败。只映射第一个 `event` item，其他类型不处理。

载荷 type=transaction 可被解码，不代表支持性能监控：正常 `transaction` item 仍被忽略。

## 字段

`event_id` 载荷优先，其次 Envelope 头，缺失则生成；提供的值必须为 32 位小写十六进制，非法返回 400。`timestamp` 无效或缺失取当前时间，明显未来时间在归一化时修正。`type` 缺省或 `default` 映射为 `error`。

其余字段丢弃。可选数组只丢非法项。

## 响应

成功接收仅代表 inbox 已提交，不代表已完成处理；同项目与 event_id 的重复接收不覆盖首次任务。错误响应为 RFC 9457 `application/problem+json`，以 `type` 区分类别，`detail` 描述原因。结构字段直接作为扩展成员平铺在顶层：解帧错误 `envelope-invalid` 带 `code` 与 `offset`，事件映射错误 `payload-invalid` 带 `reason`，协议版本不支持 `unsupported-protocol-version` 带 `version`，事件超限 `payload-too-large` 带 `limit`，配额限流 `rate-limited` 带 `limit` 与 `retry_after`。未知路径返回 404。

## 用量与限流

每次判定记一条用量：接收、限流、非法（事件解析失败、item 超量）与 `client_report` 自报丢弃。项目配置了小时配额（`event_quota_per_hour`）时，当前自然小时已接收数量达到配额即返回 429，并带 `X-Sentry-Rate-Limits: <retry_after>:error:project:quota_exceeded`，`retry_after` 为到下一个整点的秒数。

`client_report` 在配额判断之前处理，限流期间仍然记账；只有包含 `event` item 的 envelope 才可能被限流。一个 envelope 超过 100 个 item 时整包返回 400（`too_many_items`）。

告警投递记录：`GET /api/:projectId/alert-deliveries?state&limit` 返回最近投递（状态 / 目标 / 尝试次数 / 最后错误 / 入队与投递时间），`POST /api/:projectId/alert-deliveries/:deliveryId/retry` 把失败的投递改回待投递并清零尝试次数；对非 `failed` 的投递返回 404。读要 `alert:read`，重试要 `alert:write`。

告警规则是项目级资源：`GET /api/:projectId/alert-rules` 返回含停用规则的全量列表，`POST` 新建，`PUT /api/:projectId/alert-rules/:ruleId` 整条替换，`DELETE` 删除；`GET /api/:projectId/alert-hits?limit` 返回最近的命中记录（规则名已连接好）。读取要 `alert:read`，写入要 `alert:write`。列表项附带 `hits` 与 `lastFiredAt`，来自 `alert_hits` 的聚合。

用量有两个读接口：项目级 `GET /api/:projectId/usage` 返回小时桶与配额；组织级 `GET /api/organizations/:organizationId/usage?start&end&intervalSeconds&groupBy&projectIds` 返回 `{ start, end, intervalSeconds, intervals, groups: [{ outcome, reason, projectId, series, totals }] }`，`groupBy` 取 `outcome` / `reason` / `project`，未分组维度在结果里为 `null`。组织级接口只认会话登录，项目级接口也接受令牌。

## 范围与样本

当前不支持单个 item 的体积上限、附件、user/request/tags/breadcrumbs、mechanism、源码片段与完整 contexts；一个 envelope 只处理第一个 `event` item，其余丢弃。浏览器 SDK 尚未验证。能力边界见 [路线图](roadmap.md) 第 1 期「接入与可读堆栈」。

[请求样本](samples/envelope-raw.txt) 由 `vp run capture-envelope` 使用 Node SDK 生成；采集版本见依赖锁文件。
