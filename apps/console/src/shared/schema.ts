import { Option, Result, Schema, SchemaGetter, SchemaIssue } from "effect"

const issueMessageFormatter = SchemaIssue.makeFormatterStandardSchemaV1({
  leafHook: () => "",
  checkHook: (issue) =>
    issue.issue._tag === "InvalidValue" ? issue.issue.annotations?.message : undefined,
})

export const firstSchemaIssueMessage = (issue: SchemaIssue.Issue): string | undefined =>
  issueMessageFormatter(issue).issues.find((entry) => entry.message.length > 0)?.message

export const fieldErrorKey = <K extends string>(
  errorSchema: Schema.ConstraintDecoder<K>,
  schema: Schema.ConstraintDecoder<unknown>,
  value: unknown,
): K | undefined => {
  const result = Schema.decodeUnknownResult(schema)(value)
  if (Result.isSuccess(result)) return undefined
  const message = firstSchemaIssueMessage(result.failure.issue)
  return message !== undefined && Schema.is(errorSchema)(message) ? message : undefined
}

const parseStrictIntString = (raw: string): number | undefined => {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return undefined
  for (let index = 0; index < trimmed.length; index += 1) {
    const code = trimmed.charCodeAt(index)
    if (code < 48 || code > 57) return undefined
  }
  const parsed = Number.parseInt(trimmed, 10)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

const strictIntFromString = (accepts: (value: number) => boolean, errorKey: string) =>
  Schema.String.pipe(
    Schema.decodeTo(Schema.Int, {
      decode: SchemaGetter.transform((raw: string) => parseStrictIntString(raw) ?? -1),
      encode: SchemaGetter.transform((value: number) => String(value)),
    }),
    Schema.check(Schema.makeFilter((value: number) => (accepts(value) ? true : errorKey))),
  )

export type StringFieldSchema = Schema.ConstraintDecoder<unknown> & {
  readonly Encoded: string
}

export const strictIntForSchema = (target: Schema.ConstraintDecoder<number>, errorKey: string) =>
  strictIntFromString((value) => Schema.is(target)(value), errorKey)

export const nullableIntStringSchema = (
  accepts: (value: number) => boolean,
  fallback: number,
  errorKey: string,
) =>
  Schema.String.pipe(
    Schema.decodeTo(Schema.OptionFromNullOr(Schema.Int), {
      decode: SchemaGetter.transform((raw: string) => {
        const trimmed = raw.trim()
        if (trimmed.length === 0) return null
        return parseStrictIntString(trimmed) ?? fallback
      }),
      encode: SchemaGetter.transform((value: number | null) =>
        value === null ? "" : String(value),
      ),
    }),
    Schema.check(
      Schema.makeFilter((value: Option.Option<number>) =>
        Option.match(value, {
          onNone: () => true,
          onSome: (parsed) => accepts(parsed),
        })
          ? true
          : errorKey,
      ),
    ),
  )

export const filteredStringSchema = (filter: (value: string) => true | string) =>
  Schema.String.check(Schema.makeFilter(filter))

export const trimmedStringSchema = Schema.Trim

export const trimmedFilteredStringSchema = (filter: (value: string) => true | string) =>
  trimmedStringSchema.pipe(Schema.check(Schema.makeFilter(filter)))

export const localizedStandardSchema = <S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  localize: (key: string) => string | undefined,
) =>
  Schema.toStandardSchemaV1(schema, {
    checkHook: (issue) => {
      const key = firstSchemaIssueMessage(issue)
      return key === undefined ? undefined : localize(key)
    },
  })
