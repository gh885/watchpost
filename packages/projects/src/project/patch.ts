import { Option } from "effect"

export type ConfigPatch<A> =
  | { readonly _tag: "Keep" }
  | { readonly _tag: "Clear" }
  | { readonly _tag: "Set"; readonly value: A }

export const ConfigPatch = {
  keep: <A>(): ConfigPatch<A> => ({ _tag: "Keep" }),
  clear: <A>(): ConfigPatch<A> => ({ _tag: "Clear" }),
  set: <A>(value: A): ConfigPatch<A> => ({ _tag: "Set", value }),
  fromOption: <A>(field: Option.Option<Option.Option<A>>): ConfigPatch<A> =>
    Option.match(field, {
      onNone: () => ({ _tag: "Keep" }),
      onSome: (value) =>
        Option.match(value, {
          onNone: () => ({ _tag: "Clear" }),
          onSome: (some) => ({ _tag: "Set", value: some }),
        }),
    }),
}
