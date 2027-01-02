import { CorruptError, type Failure, FailureSchema, toFailureRecord } from "@watchpost/failure"
import { atDatabase } from "@watchpost/postgres"
import { Schema } from "effect"

const encodeFailureRecord = Schema.encodeEffect(Schema.fromJsonString(FailureSchema))

export const encodeIngestFailure = (failure: Failure) =>
  encodeFailureRecord(toFailureRecord(failure)).pipe(atDatabase)

export const corruptPayloadFailure = encodeIngestFailure(
  new CorruptError({ reason: "PayloadDecodeFailed" }),
)
