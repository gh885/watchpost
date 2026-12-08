# ops

只做参数解析、数据库与运行时装配、输出格式。领域操作在 `@watchpost/projects` 与 `@watchpost/identity`，入口不写 SQL、不持有业务规则。

领域失败在入口转成进程退出；包内保持 typed error，不把 CLI 的 `orDie` 惯例外溢。
