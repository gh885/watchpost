# projects

采集 key 仅授权上报，API token 归 identity。

跨包不建外键，写入方负责校验归属。

接收时固化配置快照，consumer 不以当前配置替换任务内容。

处理配置修改走 `vp run projects#configure` 并递增修订号，手写 SQL 改 `project_root` 会让快照失真。
