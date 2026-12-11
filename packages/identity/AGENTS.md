# identity

better-auth 表只镜像上游结构，升级时核对字段，不加业务列。

团队级角色暂不实现，扩展时复用 `team_member`。

Identity 只提供会话与认证入口，资源授权由调用方判定；采集 key 归 projects，API token 与 scope 归这里。token 只存摘要，禁止记录明文。

组织 token 只能是只读 scope；用户 token 的 scope 与用户当前组织角色取交集，降权后旧 token 不得继续越权。
