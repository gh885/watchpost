# projects

采集 key 不授权查询或状态命令；管理 token 只存摘要，禁止记录凭据明文。

接收时固化配置快照，consumer 不以当前配置替换任务内容。项目 ID 当前全局唯一。

修改处理配置走 `vp run projects#configure`，由语句自增修订号；手写 SQL 改 project_root 会让快照失真。
