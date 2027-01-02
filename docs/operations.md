# 运维

本地运行方式见根 [README](../README.md)。

## 升级与迁移

存量内部 ID 重写迁移会短暂锁定事件与入站队列表；执行前暂停 Worker 并等待有效租约结束，迁移不清库。旧的事件分页游标与任务 ID 需重新获取，客户端 `event_id` 与业务关联不变。

升级 Uptime 租约与项目停用策略前，停止旧 API 和 Worker，等在途请求结束再迁移。租约令牌迁移清空旧租约；项目停用迁移关闭已停用项目的规则和监控，取消项目、规则或监控已失效的未投递通知（含失败重试），保留拨测历史和已投递记录。

入站去重外键迁移会从现存错误和事务队列补齐缺失的去重记录，期间暂停三张表的写入；事务正文反查索引构建期间会阻塞 `spans` 写入。积压较多时先排空队列并安排迁移窗口。

升级事件与指纹归属前停旧 API 和 Worker，备份后迁移，再一起启动新版。附件、反馈保留，事件过期或删除后不再提供 Issue 关联。单指纹 Issue 不要求保留事件；已有合并需要完整的事件索引来拆分生命周期与发布区间。历史指纹、重定向或区间无法核对时迁移会回滚，需从备份恢复缺失数据再试。旧版合并时已删除的子 Issue 解决时间和发布锚点无法从旧快照恢复。

## 数据库诊断

仓库 Compose 已预加载 `pg_stat_statements`，迁移在当前库安装扩展。已有容器执行 `docker compose up -d --wait postgres` 与 `vp run db:migrate`（会短暂断开连接但保留数据卷）；外部 PostgreSQL 需管理员预加载该模块并启用 `compute_query_id` 后迁移。

```bash
vp run ops#database diagnostics --limit 20 --sort time
```

`--sort` 支持 `time`、`calls`、`reads`、`temp`、`wal`。默认不读取 SQL 文本；确需定位时显式加 `--include-query-text`，输出可能含敏感字面量与标识符，不应上传或公开。命令不重置统计、不授予权限；查看其他角色的完整查询信息需管理员授予 `pg_read_all_stats`。诊断口径与索引取舍见 [sql-performance.md](sql-performance.md)。
