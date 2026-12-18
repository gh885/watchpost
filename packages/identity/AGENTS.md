# identity

better-auth 表只镜像上游结构，升级时核对字段，不加业务列；团队级角色暂不实现，扩展复用 `team_member`。Identity 只提供会话与认证入口，资源授权由调用方判；采集 key 归 projects，API token 与 scope 归这里；token 只存摘要，禁止记录明文。

`AuthConfig.notifyPasswordReset` 是 better-auth 的同步回调，只在 `live` 内部桥到 `PasswordResetNotifier` 服务，调用方提供 Effect，不自己 `runFork`。组织 token 只能只读 scope；用户 token 的 scope 与当前组织角色取交集，降权后旧 token 不越权。自助签发只认会话，带 Bearer 的请求不能签发或吊销 token；用户令牌只能挂在自己可访问的项目，入口用团队过滤校验、存储再校验组织归属。吊销照 Sentry 删行，不走 `enabled` 开关；路径参数代替 Sentry 的请求体 `tokenId`。
