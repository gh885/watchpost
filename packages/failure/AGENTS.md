# failure

- 只放客户端可感知的失败词汇：驱动/解码故障在适配层折口，租约丢失用布尔返回，`Duplicate` 走独立类型不进失败码。
- 失败值不携带 `cause`（`cause` 仅随 `Cause` 进日志）；`title` 保持稳定英文摘要，中文文案只写 `detail`/`reason`。
