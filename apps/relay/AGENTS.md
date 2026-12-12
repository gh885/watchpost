# relay

入口只做协议适配、授权与持久接收，不执行归组或业务存储。

错误用 `@watchpost/contract` 的 RFC 9457 problem 类：`type` 表达类别，`detail` 只在本应用填，`context` 携带协议细节（如解码 code 与 offset）。

上报契约留在应用内：SDK 端点没有 TS 消费方，不建契约包，也不挂 `/docs`。

扩展 envelope 多 item 支持时，同时核对项目配额与限流响应，能力边界见 [路线图](../../docs/roadmap.md) 第 1 期「接入与可读堆栈」。

接入侧的判定都要留一条用量记录：接收、限流、非法、SDK 自报丢弃。配额按自然小时查 `ingest_outcomes` 的已接收数量，不另设计数器；计数与记录必须同源，否则用量页和限流会各说各话。

`client_report` 必须在配额判断之前处理，限流不能吃掉 SDK 的丢弃上报；只有含 `event` item 的 envelope 才参与配额判断。

超限是显式失败（400/429），不静默丢弃：被丢掉的 envelope 必须能在用量里找到原因。
