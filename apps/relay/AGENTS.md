# relay

入口只做协议适配、授权与持久接收，不执行归组或业务存储。错误用 RFC 9457 problem 类：`type` 表达类别，`detail` 只在本应用填，结构字段（解帧 `code`/`offset`、载荷 `reason`、体积 `limit`）平铺顶层。这些是协议词汇，不进 `@watchpost/failure`。上报契约留在应用内：SDK 端点没有 TS 消费方，不建契约包，也不挂 `/docs`。

每次接入判定都留一条用量记录：接收、限流、非法、SDK 自报丢弃。`client_report` 必须在配额判断前处理，限流不能吃掉 SDK 的丢弃上报；只有含 `event` 或 `transaction` item 的 envelope 参与配额，outcome 与限流头的 category 按 item/payload 区分 `error` 与 `transaction`，计数与记录必须同源。

超限是显式失败（400/429），不静默丢弃：被丢掉的 envelope 必须能在用量里找到原因。
