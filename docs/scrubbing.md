# 脱敏

事件在 `normalize` 里脱敏，`raw` 落库前就已是脱敏后的内容；同一条事件读到的正文、通知与导出都只可能是脱敏版本，不存在未脱敏副本。脱敏在 worker 侧完成，relay 只做协议校验与配额，不复制事件。

## 规则

照 Relay 的 `@common:filter`（[convert.rs](https://github.com/getsentry/relay/blob/master/relay-pii/src/convert.rs)）逐条搬来，替换文本统一 `[Filtered]`：

- **按键名整值替换**：`password|secret|passwd|api_key|apikey|auth|credentials|mysql_pwd|private_key|token|otp|two-factor`，以及会话与 CSRF 类 cookie 名（`sessionid`、`sentrysid`、`csrf_token` 等，见 `regexes.ts`）。`Authorization` 因含 `auth` 命中。
- **按值局部替换**：信用卡（需过 Luhn）、IBAN、PEM 私钥或公钥正文、URL 里的密码、用户目录路径、Bearer 头、JWT、美国 SSN。
- **cookie 头**：`Cookie` / `set-cookie` 里只替换敏感 cookie 的值，`theme=dark` 一类保留。

不改动的字段与 Sentry 一致：`debug_meta`、`User-Agent`、事件 `message`、`exception.values[].value`。栈帧本身会脱敏，`abs_path` 里的用户目录被替换，`filename` 与归组用的 `function`/`lineno` 不受影响。

## 取舍

- **邮箱与 IP 默认保留**。Sentry 的 `@common:filter` 不含 `@email` 与 `@ip`，两者都要项目显式开启；这里保持同样默认，否则分诊时看不到受影响的用户。项目级 `sensitiveFields`/`safeFields`/`scrubIpAddresses` 开关留到后面。
- **归组与标题用未脱敏的事件**。`normalize` 只脱敏持久化的 `raw`，`event.event` 仍供 `describe` 与 `getGrouping` 使用；标题因此与 Sentry 一样保留异常原文。
- **规则是模块常量**。改规则会改变已存数据的语义，所以不放进环境变量；项目级配置需要单独的列与快照，按[配置分层](../AGENTS.md)走项目数据。
