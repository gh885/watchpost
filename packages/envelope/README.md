# @watchpost/envelope

Sentry Envelope 的解帧与事件映射。`parseEnvelope` 返回 `Result<Envelope, ParseFailure>`；`decodeEvent` 返回 Effect，缺省事件 ID 通过 `effect/crypto` 的 `SecureRandom` 服务生成，应用入口提供 `SecureRandom.layerWebCrypto`。

写法约束见 [AGENTS.md](AGENTS.md)，协议本身见 [docs/protocol.md](../../docs/protocol.md)。
