import type { Event } from "@watchpost/interfaces";
import { Context, Effect, Layer, Queue } from "effect";

export class EventStream extends Context.Service<
  EventStream,
  {
    readonly insert: (event: Event) => Effect.Effect<void>;
  }
>()("watchpost/eventstream/EventStream") {
  static readonly inMemory = (options: {
    readonly capacity: number;
    readonly consume: (event: Event) => Effect.Effect<void>;
  }): Layer.Layer<EventStream> =>
    Layer.effect(
      EventStream,
      Effect.gen(function* () {
        const queue = yield* Queue.bounded<Event>(options.capacity);

        const drain = Queue.take(queue).pipe(
          Effect.flatMap((event) =>
            options
              .consume(event)
              .pipe(
                Effect.catchDefect((defect) => Effect.logError("EventStream 消费失败", defect)),
              ),
          ),
          Effect.forever,
        );
        yield* Effect.forkScoped(drain);

        return EventStream.of({
          insert: Effect.fn("EventStream.insert")((event: Event) =>
            Effect.asVoid(Queue.offer(queue, event)),
          ),
        });
      }),
    );
}
