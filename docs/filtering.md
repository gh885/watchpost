# 入站过滤

在鉴权（见 [protocol.md](protocol.md)）之后、配额判定（见 [quota.md](quota.md)）之前执行。

## 来源白名单

鉴权后按项目 `allowed_domains` 校验 `Origin`（回退 `Referer`）；空列表不限制，非空时要求协议/主机（支持标签边界子域通配与端口）命中至少一条，否则 403 记 `outcome = "invalid"`、`reason = "cors"`。

## 过滤规则

内置 `localhost`、`browser_extensions`、`web_crawlers` 与自定义 `client_ips`、`releases`、`error_messages`、`ignore_transactions`，在基础校验之后、配额判定之前执行；命中返回 200 `{ id }`，记 `outcome = "filtered"` 及对应 reason，不消耗配额且跳过附件持久化与事件入队。

过滤引擎在 `apps/relay/src/filter`，为纯函数实现，禁止动态 `new RegExp`，避免用户输入触发 ReDoS；依赖 `node:net`，不进 `@watchpost/events` 根出口。

对照 Sentry Relay：`relay-filter/src/origin.rs`、`common.rs`、`config.rs`、`client_ips.rs`、`releases.rs`、`error_messages.rs`、`localhost.rs`、`browser_extensions.rs`、`web_crawlers.rs`、`transaction_name.rs`；不适用：空 `allowed_domains` 视为不限制而非全拒，暂不内置 `legacy-browsers`，glob 匹配用线性双指针实现（不构造动态 `RegExp`）。
