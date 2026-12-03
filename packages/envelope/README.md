# envelope

`parseEnvelope` 返回解帧 Result；`decodeEvent` 返回 Effect Option，无 event item 时为 none，缺失 ID 由 SecureRandom 生成。

格式与字段范围见 [接入协议](../../docs/protocol.md)。
