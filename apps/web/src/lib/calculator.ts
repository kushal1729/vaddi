/** Works out + - * / ( ) and % exactly as written. It reads the sum itself, so it can never run code. */
export function calculate(expression: string): number {
  const bad = new Error('Write a sum with numbers, + - * / ( ) and %, like (200000 / 7250) + 1')
  if (expression.length > 300) throw bad
  const tokens = expression.replace(/[₹,]/g, '').replace(/[×x]/g, '*').replace(/÷/g, '/').match(/\d+(?:\.\d+)?|\S/g) ?? []
  let at = 0
  const percent = (value: number): number => (tokens[at] === '%' ? (at++, percent(value / 100)) : value)
  const factor = (): number => {
    const token = tokens[at++]
    if (token === '-') return -factor()
    if (token === '(') {
      const inside = sum()
      if (tokens[at++] !== ')') throw bad
      return percent(inside)
    }
    if (!token || !/^\d/.test(token)) throw bad
    return percent(Number(token))
  }
  const product = (): number => {
    let value = factor()
    while (tokens[at] === '*' || tokens[at] === '/') value = tokens[at++] === '*' ? value * factor() : value / factor()
    return value
  }
  const sum = (): number => {
    let value = product()
    while (tokens[at] === '+' || tokens[at] === '-') value = tokens[at++] === '+' ? value + product() : value - product()
    return value
  }
  const value = sum()
  if (at !== tokens.length) throw bad
  if (!Number.isFinite(value)) throw new Error('That divides by zero')
  return Math.round(value * 100) / 100
}
