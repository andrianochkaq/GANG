// Moves the row at `index` one place up (-1) or down (1); other moves and
// moves past an end give the same list back.
export function moveRow<Row>(rows: readonly Row[], index: number, direction: -1 | 1): Row[] {
  const target = index + direction;
  if (index < 0 || index >= rows.length || target < 0 || target >= rows.length) {
    return [...rows];
  }
  const moved = [...rows];
  [moved[index], moved[target]] = [moved[target], moved[index]];
  return moved;
}
