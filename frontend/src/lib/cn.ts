/** Join class names, dropping anything falsy. */
export function cn(...values: (string | false | null | undefined)[]) {
  return values.filter(Boolean).join(' ')
}
