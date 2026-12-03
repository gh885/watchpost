# envelope

非法可选字段只丢该字段，数组只丢非法项；event_id 非法则拒绝事件。缺路径的帧、缺 type/value 的异常值没有消费价值，整项丢弃。

协议容错与映射属于这里，归一化属于 ingest。解析失败只提供 code/offset，用户文案留在 relay。

载荷 schema 由 `EventSchema.fields` 派生：新字段默认可容忍、非法即丢弃；需要严格或改名的字段必须显式覆盖。解帧是字节操作，不用 Schema。
