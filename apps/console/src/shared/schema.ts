import { firstSchemaIssueMessage } from "@watchpost/contract"
import { Equal, Function, Result, Schema, SchemaGetter, SchemaIssue } from "effect"

export const strictIntForSchema = (target: Schema.Schema<number>, errorKey: string) => {
  const accepts = Schema.is(target)
  return Schema.Trim.check(Schema.makeFilter((raw) => /^\d+$/u.test(raw) || errorKey)).pipe(
    Schema.decodeTo(Schema.FiniteFromString),
    Schema.check(Schema.makeFilter((value) => accepts(value) || errorKey)),
  )
}

export const nullableIntStringSchema = (target: Schema.Schema<number>, errorKey: string) =>
  Schema.Trim.pipe(
    Schema.decodeTo(Schema.OptionFromNullOr(strictIntForSchema(target, errorKey)), {
      decode: SchemaGetter.transform((raw: string) => (raw === "" ? null : raw)),
      encode: SchemaGetter.transform((value: string | null) => value ?? ""),
    }),
  )

export const formDecoder = <Values extends object, Parsed>(
  schema: Schema.Codec<Parsed, Values>,
) => {
  const decode = Function.memoize(Schema.decodeResult(schema, { errors: "all" }))
  const validator = (localize: (key: string) => string | undefined) => {
    const format = SchemaIssue.makeFormatterStandardSchemaV1()
    return ({ value }: { readonly value: Values }) => {
      const result = decode(value)
      if (Result.isSuccess(result)) return undefined
      const fields: Record<string, string> = {}
      for (const issue of format(result.failure.issue).issues) {
        const field = issue.path?.[0]
        if (typeof field === "string") fields[field] ??= localize(issue.message) ?? issue.message
      }
      return { fields }
    }
  }
  return {
    parse: (value: Values) => Result.getOrThrow(decode(value)),
    unchanged: (value: Values, current: Parsed) => {
      const result = decode(value)
      return Result.isSuccess(result) && Equal.equals(result.success, current)
    },
    validator,
  }
}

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
