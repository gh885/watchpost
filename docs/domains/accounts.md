# 项目、账号与审计

覆盖项目生命周期与停用（`@watchpost/projects`）、认证授权（`@watchpost/identity`）、删除与审计（`@watchpost/audit`）以及控制台取舍。

## 项目

- 项目 ID 保持整数以兼容 Sentry SDK DSN；`project_teams.team_id` 无跨包外键，入口必须用 `MembershipStore.organizationTeams` 校验组织归属。
- 修改 `project_root` 必须走领域入口以递增 `configRevision`，手写 SQL 会让任务快照失真。
- 不实现 Sentry `secret_key` 与私有 DSN（鉴权见 [protocol.md](../protocol.md)）；轮换不原地改 key，停用最后一个 key 不保护。

### 项目停用

对照 Sentry `src/sentry/deletions/defaults/project.py` 的项目级生命周期边界。这里软停用而非级联销毁历史。入站写入与重放补正文先在各自事务中对启用项目取 `FOR SHARE`，与停用更新互斥。停用先提交时，任务只按有效租约确认出队，不生成业务事实或重复计入用量；写入先取得锁时，停用等业务和出队一起提交或回滚。

停用与项目子资源写入共用项目行锁。停用事务先关闭告警规则、Cron 和 Uptime，撤销拨测租约，再用新语句快照取消未投递通知，覆盖刚结束的求值和拨测。已有进行中签到仍按原期限收尾，不触发事故或通知。单独删除监控同样取消该监控未投递的通知。已经交给发送方的请求无法撤回，但旧租约不能再安排重试。

## 认证与授权

- better-auth 表只镜像上游结构，升级时核对字段，禁止加业务列；团队级角色若需扩展复用 `team_member`。
- Identity 只提供认证，资源授权由调用方判定；token 只存摘要，禁止记录明文；吊销照 Sentry 直接删行，不走 `enabled` 开关。
- `AuthConfig.notifyPasswordReset` 的同步回调只在 `live` 内桥到 `PasswordResetNotifier`，调用方提供 Effect，不自己 `runFork`。

## 删除与审计

成功修改与审计同事务，审计失败必须回滚修改；授权与外部目标校验在事务前完成。无实际修改不记审计，“未找到”不算成功修改。

删除用 PostgreSQL `DELETE … RETURNING` 返回实际删除对象，审计、删除与关联清理同事务，不先读全列表补审计信息。参考 Sentry `src/sentry/core/endpoints/project_key_details.py` 与 `src/sentry/projects/services/project_key/impl.py`；不沿用其实例删除触发跨 silo Outbox 的机制，本项目用显式事务绑定清理。

## 控制台相对 Sentry 的取舍

沿用 Sentry 两层侧边栏，路由去掉 org slug、项目用不可变 `projectId`；刻意偏差：无项目星标、右列用所属团队代替事件量、搜索本地过滤、通用设置显式保存（单值开关即时保存）。
