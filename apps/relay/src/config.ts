import { ByteSize, Config } from "effect";

export const relayConfig = Config.all({
  port: Config.Port("PORT").pipe(Config.withDefault(4400)),
  maxBodyBytes: Config.ByteSize("MAX_BODY_BYTES").pipe(Config.withDefault(ByteSize.megabytes(1))),
  eventQueueCapacity: Config.Int("EVENT_QUEUE_CAPACITY").pipe(Config.withDefault(1024)),
  logLevel: Config.LogLevel("LOG_LEVEL").pipe(Config.withDefault("Info")),
});
