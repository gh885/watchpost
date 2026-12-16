import { Option } from "effect"

export const whenSome = <A, B>(option: Option.Option<A>, fn: (value: A) => B): B | undefined =>
  Option.isSome(option) ? fn(option.value) : undefined
