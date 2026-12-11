# issues

GroupHash 行在调用方事务中锁定，再创建或定位 Issue。record 与事件插入、任务确认必须同事务，重复事件由回滚保证不重复计数。

缺失位置与级别不覆盖已有值。

resolved 的 Issue 收到解决之后的事件时重开为 unresolved 并写活动记录，活动 `actor_id` 为空表示自动回归。判断基准是事件时间而非接收时间，5 秒宽限避免与并发解决抢跑；迟到事件（时间早于解决时刻）不重开，与 [Sentry `_handle_regression`](https://github.com/getsentry/sentry/blob/master/src/sentry/event_manager.py) 一致，不按接收顺序改判。

状态修改先锁定 Issue，活动记录同事务；相同状态不新增活动，操作者取授权上下文，禁止传入凭据明文。

删除按 ingest 的锁顺序：先锁 `group_hashes` 再锁 Issue，然后分批删事件索引行，最后删 Issue，活动记录与归组指纹随外键级联删除。归组指纹被删意味着同一错误再上报会新建 Issue；事件正文不在这里删，交给保留期清理回收。

归组与描述规则不在这里。

列表查询分模块（指标、筛选与游标、排序与投影），游标、排序主键与次级排序必须一起改。Issue 的规范 Schema 与枚举词汇只在 `model` 子路径，根入口含存储实现，不供前端使用。
