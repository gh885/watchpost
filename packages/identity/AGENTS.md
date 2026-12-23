# identity

- better-auth 表只镜像上游结构，升级时核对字段，禁止加业务列；团队级角色若需扩展复用 `team_member`。
- Identity 只提供认证，资源授权由调用方判定；token 只存摘要，禁止记录明文；吊销照 Sentry 直接删行，不走 `enabled` 开关。
- `AuthConfig.notifyPasswordReset` 的同步回调只在 `live` 内桥到 `PasswordResetNotifier`，调用方提供 Effect，不自己 `runFork`。
