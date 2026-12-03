# relay

入口只做协议适配、授权与持久接收，不执行归组或业务存储。envelope 端点使用 handleRaw，忽略 content-type。

错误用 `@watchpost/api` 的 RFC 9457 problem 类：`type` 表达类别，`detail` 只在本应用填，`context` 携带协议细节（如解码 code 与 offset）。

上报契约留在应用内：SDK 端点没有 TS 消费方，不建契约包，也不挂 `/docs`。
