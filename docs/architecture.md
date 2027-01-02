# 架构

## 跨包不变量

- 领域包统一两个出口：根入口（`src/index.ts`，浏览器安全的纯 Schema / Brand ID / 纯函数，不得引入 `node:` 内建或存储，浏览器与契约只许用它）与 `./db`（`src/db.ts`，Drizzle 表 + 服务 + 仅 Node 可用的函数与运维查询）。包内按聚合分目录，单聚合包以包根为聚合：`model.ts` 是纯领域定义，`schema.ts` 是 Drizzle 表，二者互不依赖也不依赖服务文件；一个 `Context.Service` 一个文件，文件名为类名的 kebab-case，Layer 以 `static readonly layer` 挂在类上且只做声明与接线，SQL 与逻辑按能力拆文件并由 `lint/watchpost.ts` 机审；跨包不建数据库外键，归属校验由调用方显式保证；跨域查询与清理经所有者包导出函数，不直接导入他域表（`issues` 例外，直接使用 `eventstore` 的真实 `events` 表，`eventstore` 不反向依赖 `issues`）；跨领域共享的实体标识（`ProjectId`、`OrganizationId`、`TeamId`、`IssueId` 与 slug 规则）归 `wire`，单领域实体标识归所属领域包。无存储的纯词汇包（`wire`、`events`、`envelope`、`search`）只保留根入口且须浏览器安全；依赖 `node:` 内建的入站过滤引擎归 `relay`，不入词汇包。
- 依赖严格单向无环（`.fallowrc.json` 与 `vite.config.ts` 机审）：`apps/*` 零互引；`apps/console` 仅依赖 `@watchpost/contract`；跨领域写入管线收口在 `@watchpost/ingest`；搜索语法引擎收口在 `@watchpost/search`。
- 时间范围统一半开区间 `[start, end)`；并发不变量由数据库约束与行锁承载；Schema 只做边界解码；迁移统一收在根 `drizzle/`。
- 接收时间与项目配置快照在入口固化，重试不得以当前配置替换任务。项目是否启用不属于快照。
- 性能问题的检测证据与原始 check-in 配置属于入站事实词汇，不依附问题存储或监控归一化；共用模型不得导致检测、协议解析与领域存储互相依赖。原始 schedule unit 保持宽字符串，合法性与默认值由监控领域归一化。参考 Sentry `src/sentry/issues/issue_occurrence.py`、`src/sentry/monitors/types.py`；不沿用 Django 实体、整数 GroupType 注册或 Kafka 传输模型。
- 外部通知一律经同事务 Outbox 发布，禁止在业务事务内发起外部 HTTP/SMTP。
- span 命名与函数名一致（`<域>.<动作>`），路径标识用 `Effect.annotateCurrentSpan`，不另起 `Effect.withSpan`。

## 活动流消费取舍

参考 Sentry `src/sentry/post_process_forwarder/post_process_forwarder.py` 的“先处理后提交 offset”；不沿用 Kafka 分区分配与 Arroyo，改由 PostgreSQL 事务级 advisory lock 串行化同名消费者的处理与游标重置。每批业务写入与游标同事务，禁止在事务内引入外部 I/O 或无限批量。过期计数事实只清理至所有消费者都已提交的位置；缺少任一游标时暂停清理。

序列取号不代表提交。活动流必须使用 `READ COMMITTED`，只在插入时由默认序列取号（`CACHE 1`，不预取、不回拨）。连续批次直接消费；遇到空洞时用短暂的 `SHARE` 表锁等已取号的写事务结束，回滚到保存点释放锁，再用新快照重读至首读上界。不能把重读范围延伸至新写入，否则又会遇到未经确认的空洞。锁等待超时则整批回滚重试，不凭事实年龄跳过空洞。

## 项目停用

对照 Sentry `src/sentry/deletions/defaults/project.py` 的项目级生命周期边界。这里软停用而非级联销毁历史。入站写入与重放补正文先在各自事务中对启用项目取 `FOR SHARE`，与停用更新互斥。停用先提交时，任务只按有效租约确认出队，不生成业务事实或重复计入用量；写入先取得锁时，停用等业务和出队一起提交或回滚。

停用与项目子资源写入共用项目行锁。停用事务先关闭告警规则、Cron 和 Uptime，撤销拨测租约，再用新语句快照取消未投递通知，覆盖刚结束的求值和拨测。已有进行中签到仍按原期限收尾，不触发事故或通知。单独删除监控同样取消该监控未投递的通知。已经交给发送方的请求无法撤回，但旧租约不能再安排重试。

## 上报重放与清理

参考 Sentry `src/sentry/event_manager.py` 对重复事件的处理边界，但不采用 Snuba 按天去重、后写覆盖策略。入站去重记录必须覆盖两条事件队列中任务的完整生命周期，包括可重试的失败行。任务出队后仍按接收时间保留到去重窗口结束。

持久化以 `(project_id, event_id)` 为共享身份。错误索引、事务根 Span 任一存在时，重放不能再生成另一份业务事实；根 Span 冲突必须回滚整批子 Span。重放只能补缺失正文，不能覆盖已有内容或延长保留期。清理先删过期索引与 Span，再确认两类引用均不存在才删正文，避免清理过程中晚提交的任务留下空索引。

硬删除对照 Sentry `src/sentry/deletions/defaults/group.py` 的索引与正文联动。PostgreSQL 在批次取满前先锁定候选，不能把并发删除造成的短批当成末批。按实际删掉的事件 ID，在同一事务的下一条语句中检查正文归属，这样才能看见等待索引锁期间刚提交的正文修复。仍有事务根引用的正文不能删除；入站去重窗口独立生效。

## 事件归属

参考 Sentry `src/sentry/tasks/merge.py`、`unmerge.py` 对附件和用户报告的迁移。这里不复制 Issue 外键，也不异步回填：附件按项目和事件 ID、反馈按项目和关联事件 ID 关联当前错误索引。事件尚未到达、过期或删除时，附件和反馈按自身接收时间保留，不再引用旧 Issue。反馈自身的环境、版本优先，缺失时从关联事件读取。

合并与拆分沿用上述任务按指纹迁移事件的语义，但不从留存事件重算生命周期。单指纹直接使用 Issue 汇总；合并期间按指纹独立累计，拆分时两侧次数之和必须等于原总数。发布区间和旧 ID 跟随稳定指纹，删除发布不会被快照复活。每个子根同时只能有一个有效父指纹，拆分只移动该根下仍相连的子树。按指纹 ID、Issue ID 分别升序加锁，再原子取走分诊快照；旧 ID 仍指向该指纹的当前 Issue。

不同于 Sentry 继承源组状态，拆出的问题使用新 ID，恢复合并前的分诊状态、解决时间和发布锚点。解决时间不从合并后的混合时间线反推。告警计数事实跟随事件指纹，分诊活动跟随操作时的根；归属迁移不改活动 ID、幂等键或消费水位。旧版已合并且无法归因的分诊活动留在原时间线上。

## Release 删除与保留

参考 Sentry `src/sentry/models/release.py` 的 `get_unused_filter`、`src/sentry/deletions/defaults/release.py` 与 `src/sentry/releases/endpoints/release_deploys.py`。这里不使用固定 90 天、异步级联或 Sentry 特有的发布实体。自动清理沿用事件截止时间：创建、正式发布、所有项目最后出现及所有部署完成时间都早于截止点才可删除。项目环境的最近部署按完成时间与 ID 排序，不让迟到的旧部署覆盖新部署。

Release 行是入站、部署、提交替换和删除的互斥点。自动清理跳过在写行，锁后用新语句快照复查项目与部署，仅清除实际删除 ID 的跨域关联。手动删除另按指纹、Issue 顺序锁定关联，拒绝仍有未解决问题的 Release；自动保留期不因历史问题未解决而无限延长。

## Issue 搜索与翻页

参考 Sentry `src/sentry/search/snuba/executors.py` 的先筛事件、再按问题聚合。用 PostgreSQL 关联查询替代 Snuba：环境、版本、标签和 `has` 必须在同一条错误事件或性能记录上满足，否定也逐条判定。搜索串与外层筛选取交集。显式时间窗口要求窗口内有匹配记录；只查问题属性或发布归属时，即使明细已清理也能查到历史问题。

次数排序、用户排序、趋势和周期统计共用事实范围；`times_seen` 仍是问题生命周期次数，`user_count` 在匹配的留存明细中跨时间去重。问题属性与事件条件混合的 `OR` 在每条记录上求值，其中的聚合条件只依赖外层必选事实条件，不反过来依赖本分支的结果。

同一页的排序和明细共用只读快照。列表游标绑定排序与首屏时间窗口，旧游标需从第一页重新获取。翻页不长期持有数据库快照，迟到写入和分诊变化仍能改变后续结果。

## Trace 分页

参考 Sentry `src/sentry/api/endpoints/organization_traces.py` 的候选 Trace 分页，不引入 EAP 采样。先在筛选项目中选取 Trace，再在可读项目范围补齐 Span 与错误；同一响应共用只读快照。偏移上限约束的是页起点，不裁掉合法页内的数据；没有合法的下一页起点时不返回续页偏移。事务事件并列时用完整的项目内标识打破平局。

## 时间序列统计

参考 Sentry `src/sentry/snuba/metrics/query.py` 对时间范围和粒度的联合校验。这里按 PostgreSQL `date_bin` 的 Unix 纪元对齐，首尾不满整桶也占一个点；超限明确拒绝，不向下取整或截断尾部。用量源数据按分钟预聚合，以分钟桶起点归属窗口，只支持整分钟倍数的粒度。

事务概览、Web Vitals 和序列共用一个只读快照。吞吐率的分母是当前桶和查询窗口的交集时长；不完整标记只提示边界和上报延迟，不补齐未查询的时间。

## Cron 签到与时钟

参考 Sentry `src/sentry/monitors/consumers/monitor_consumer.py`、`validators.py` 与 `logic/monitor_environment.py`。同步 Ping 与队列签到没有共同的 Kafka 顺序；显式 GUID 先按项目与 GUID 加事务锁，再锁定监控。配置变更、签到和时钟扫描以监控行为互斥边界，扫描跳过在写的监控。已结束或归属不符的签到不创建环境、不写 SDK 配置；SDK 配置仅接受比当前版本更新的接收时间。监控和环境独立静音，不复制开关。

修改计划、时区或重新启用时从变更时刻重排已有环境；只改容差不移动预期时间。运行上限从签到首次开始计算，变更时同步重算在途超时点。历史清理不删除进行中的签到，超时耗时不计扫描延迟。

## 拨测与队列租约

对照 Sentry `src/sentry/consumers/dlq.py` 的单条隔离与全坏批次仍须推进的原则。单库不另建死信队列，入站和通知领取逐条核对载荷与队列归属，坏行凭有效租约转 `failed`，不影响同批合法任务。整批损坏时最多再领一批，随后交还轮询循环，避免无界扫描阻塞停机。

参考 Sentry `src/sentry/uptime/consumers/results_consumer.py` 对过时结果的判定。单库不引入多区域结果排序与补点队列，以数据库时钟和每次领取的唯一令牌判定所有权；修改监控使在途拨测作废。只有持有有效租约的拨测可以写入检查、变更事故与生成通知。入站和投递队列的成功、失败与耗尽也适用同一所有权条件，不能用事务开始时间代替结算时间。

Worker 从发起领取时开始计时，同批共享执行截止点，为数据库结算预留租期的 20%。预算不足不再启动外部调用；超时走正常重试策略。外部投递仍是至少一次语义，不能从超时判断对端是否已处理。对照 Sentry `src/sentry/sentry_apps/services/legacy_webhook/service.py` 的异步投递与 `src/sentry/uptime/consumers/results_consumer.py` 的响应处理，本地用 Effect HTTP 请求作用域管理连接和重定向，不等未使用的响应正文；仅配置正文断言时限量读取。

Sentry `src/sentry/hybridcloud/models/outbox.py` 在处理后删除消息；这里保留投递历史和失败重放窗口。积压和重试时间不能抵扣终态保留期。成功通知按 `delivered_at` 清理；失败任务（含重试耗尽）的 `available_at` 记最终失败时间，耗尽不覆盖最后一次实际错误。重放后再次结算重新起算。

## 删除与审计

成功修改与审计同事务，审计失败必须回滚修改；授权与外部目标校验在事务前完成。无实际修改不记审计，“未找到”不算成功修改。

删除用 PostgreSQL `DELETE … RETURNING` 返回实际删除对象，审计、删除与关联清理同事务，不先读全列表补审计信息。参考 Sentry `src/sentry/core/endpoints/project_key_details.py` 与 `src/sentry/projects/services/project_key/impl.py`；不沿用其实例删除触发跨 silo Outbox 的机制，本项目用显式事务绑定清理。

## 控制台相对 Sentry 的取舍

沿用 Sentry 两层侧边栏，路由去掉 org slug、项目用不可变 `projectId`；刻意偏差：无项目星标、右列用所属团队代替事件量、搜索本地过滤、通用设置显式保存（单值开关即时保存）。
