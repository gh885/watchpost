import { Effect, Layer } from "effect";
import { HttpApi, HttpApiBuilder } from "effect/http-api";
import { eventsGroup } from "./events/api.ts";
import { listRecentEvents } from "./events/handler.ts";
import { healthGroup } from "./health.ts";
import { issuesGroup } from "./issues/api.ts";
import { listIssues, setIssueStatus } from "./issues/handler.ts";

const api = HttpApi.make("api").add(healthGroup).add(eventsGroup).add(issuesGroup);

const healthHandlers = HttpApiBuilder.group(api, "health", (handlers) =>
  handlers.handle("health", () => Effect.succeed({ ok: true })),
);

const eventsHandlers = HttpApiBuilder.group(api, "events", (handlers) =>
  handlers.handle("recentEvents", listRecentEvents),
);

const issuesHandlers = HttpApiBuilder.group(api, "issues", (handlers) =>
  handlers.handle("listIssues", listIssues).handle("setIssueStatus", setIssueStatus),
);

export const apiRoutes = HttpApiBuilder.layer(api).pipe(
  Layer.provide([healthHandlers, eventsHandlers, issuesHandlers]),
);
