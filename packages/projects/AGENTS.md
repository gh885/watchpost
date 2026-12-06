# projects

采集 key 仅授权上报，API token 归 identity。

项目必须关联所属组织的至少一个 team；跨包不建外键，写入方负责校验归属。项目 ID 全局唯一，slug 在组织内唯一。

接收时固化配置快照，consumer 不以当前配置替换任务内容。

修改处理配置走 `vp run projects#configure`，由语句自增修订号；手写 SQL 改 project_root 会让快照失真。
