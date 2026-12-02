import type { ProjectEvent } from "@watchpost/interfaces";
import { Context, Effect, Layer, Queue } from "effect";

export class EventStream extends Context.Service<
  EventStream,
  {
    readonly insert: (event: ProjectEvent) => Effect.Effect<void>;
  }
>()("watchpost/eventstream/EventStream") {
  static readonly inMemory = <E>(options: {
    readonly capacity: number;
    readonly consume: (event: ProjectEvent) => Effect.Effect<void, E>;
  }): Layer.Layer<EventStream> =>
    Layer.effect(
      EventStream,
      Effect.gen(function* () {
        const queue = yield* Queue.bounded<ProjectEvent>(options.capacity);

        const drain = Queue.take(queue).pipe(
          Effect.flatMap((event) =>
            options.consume(event).pipe(
              Effect.catch((error) => Effect.logError("EventStream 消费失败", error)),
              Effect.catchDefect((defect) => Effect.logError("EventStream 消费缺陷", defect)),
            ),
          ),
          Effect.forever,
        );
        yield* Effect.forkScoped(drain);

        return EventStream.of({
          insert: Effect.fn("EventStream.insert")((event: ProjectEvent) =>
            Effect.asVoid(Queue.offer(queue, event)),
          ),
        });
      }),
    );
}
