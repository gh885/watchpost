# envelope

非法可选字段只丢该字段，数组只丢非法项；`event_id` 非法拒绝事件；缺路径的帧、缺 `type`/`value` 的异常值整项丢弃；span 缺 `span_id` 或起止时间整项丢弃。

event item 识别 `event` 与 `transaction` header type：transaction 载荷缺 `type` 时默认 `transaction`，否则按载荷；一个 envelope 只取第一个事件类 item，事务通常单独一包。协议容错与映射属于这里，归一化属于 ingest。解析失败只提供 code/offset，用户文案留在 relay。

载荷 schema 由 `EventSchema.fields` 派生：新字段默认可容忍、非法即丢；需严格或改名的字段显式覆盖。解帧是字节操作，不用 Schema。
