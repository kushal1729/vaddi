/** Rows as a file Excel opens correctly, Telugu and Hindi included. */
export function toCsv(rows: string[][]) {
  // Excel runs a cell that starts like a formula, so those get a quote mark in front. A plain negative number cannot run.
  const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) && !/^-\d+(\.\d+)?$/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`
  return `\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`
}
