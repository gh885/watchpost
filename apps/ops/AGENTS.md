# ops

只做参数解析、数据库与运行时装配、输出格式。领域操作与运维查询归各领域包（`@watchpost/projects`、`@watchpost/identity`、`@watchpost/inbox`、`@watchpost/alerts`、`@watchpost/postgres`），入口不写 SQL、不持有业务规则。`configure-project` 仅修改显式传入的配置项，清零须传 `--clear-*`。领域失败在入口转成进程退出；包内保持 typed error，不把 CLI 的 `orDie` 惯例外溢。
