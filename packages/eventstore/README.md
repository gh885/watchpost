# eventstore

EventStore 提供事件写入、摘要分页与详情查询。支持按 Issue、环境、版本和发生时间过滤；详情包含归一事件与处理依据。

修改表结构后运行 `vp run eventstore#db:generate`；开发库迁移统一使用根目录 `vp run db:migrate`。
