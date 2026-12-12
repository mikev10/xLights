/** Split `count` items into the fewest rows of at most `perRowMax`, sharing them equally (rows differ by at most 1). */
export function balanceRows(count: number, perRowMax: number): number[] {
  if (count <= 0) return []
  if (perRowMax <= 0) return [count]
  const rows = Math.ceil(count / perRowMax)
  const base = Math.floor(count / rows), extra = count % rows
  return Array.from({ length: rows }, (_, i) => base + (i < extra ? 1 : 0))
}
