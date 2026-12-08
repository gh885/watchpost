# projects

采集 key 仅授权上报，API token 归 identity。

跨包不建外键，写入方负责校验归属。

接收时固化配置快照，consumer 不以当前配置替换任务内容。

处理配置修改走 `vp run ops#configure-project` 并递增修订号，手写 SQL 改 `project_root` 会让快照失真。

ID 与 slug 的规范 Schema 在 `src/model.ts`，浏览器侧通过 `@watchpost/projects/model` 引用；根入口含存储实现，不供前端使用。
