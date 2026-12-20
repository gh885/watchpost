# 脱敏

事件在 `normalize` 里脱敏，`raw` 落库前已是脱敏后的内容；读到的正文、通知与导出都只有脱敏版本。脱敏在 worker 完成，relay 只做协议校验与配额。

## 规则

照 Relay `@common:filter`（[convert.rs](https://github.com/getsentry/relay/blob/master/relay-pii/src/convert.rs)）逐条搬来，替换文本统一 `[Filtered]`：

- 按键名整值替换：`password|secret|passwd|api_key|apikey|auth|credentials|mysql_pwd|private_key|token|otp|two-factor` 与会话/CSRF 类 cookie 名（见 `regexes.ts`）；`Authorization` 因含 `auth` 命中。
- 按值局部替换：信用卡（过 Luhn）、IBAN、PEM 密钥、URL 密码、用户目录路径、Bearer 头、JWT、美国 SSN。
- `Cookie` / `set-cookie` 只替换敏感 cookie 值，`theme=dark` 等保留。

与 Sentry 一致不脱敏：`debug_meta`、`User-Agent`、事件 `message`、`exception.values[].value`。栈帧的 `abs_path` 会脱敏，`filename` 与归组用的 `function`/`lineno` 不变；栈帧 `vars` 按键名与内容规则脱敏。

## 取舍

邮箱与 IP 默认保留（Sentry 同默认），项目级 `sensitiveFields`/`safeFields`/`scrubIpAddresses` 留到后面。归组与标题用未脱敏的 `event.event`，与 Sentry 一样保留异常原文。规则是模块常量，改规则会改变已存数据语义；项目级配置按[配置分层](../AGENTS.md)走项目数据。
