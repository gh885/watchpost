# issues

GroupHash 行在调用方事务中锁定，再创建或定位 Issue。record 与事件插入、任务确认必须同事务，重复事件由回滚保证不重复计数。

缺失位置与级别不覆盖已有值。resolved 暂不自动重开。

状态修改先锁定 Issue，活动记录同事务；相同状态不新增活动，操作者取授权上下文，禁止传入凭据明文。

归组与描述规则不在这里。

列表查询分模块：指标在 `postgres/list-metrics.ts`，筛选与游标在 `postgres/list-conditions.ts`，排序、投影与解码在 `postgres/list-query.ts`。游标、排序主键与次级排序必须一起改。

`src/model.ts` 持有 Issue 的规范 Schema 与枚举词汇（ID、状态、优先级、排序、趋势、视图、范围、视图输入），存储实现与 `model.ts` 分文件；对外统一走 `@watchpost/issues/model`，根入口含存储实现，不供前端使用。
