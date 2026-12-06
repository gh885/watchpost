# postgres

仅此包创建数据库连接。需要加入调用方事务的 store 方法在调用时解析 Db，不能在 Layer 装配时捕获连接；允许由此产生的 Db 依赖泄漏诊断。

连接层对查询标识符转 snake_case、结果转 camelCase；better-auth 裸查询依赖双向转换，不能只保留一侧。

DDL 和迁移归持表包所有。启动连接失败视为缺陷。
