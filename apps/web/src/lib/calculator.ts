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

const plainDigits = (text: string) => text.replace(/[०-९౦-౯]/g, (digit) => String((digit.charCodeAt(0) & 15) - 6))
const units: [RegExp, number][] = [[/^(k|thousand|వే|हज)/i, 1e3], [/^(la|లక్ష|ला)/i, 1e5], [/^million/i, 1e6], [/^(cr|కోట|कर)/i, 1e7]]
const amounts = new RegExp(`(\\p{Sc}\\s*)?(\\d[\\d,]*(?:\\.\\d+)?)(?:\\s*(k(?![\\p{L}])|thousand|lakh|lac|crore|million|${'వేల|లక్ష|కోట|हज़ार|हजार|लाख|करोड़|करोड'.normalize()}))?`, 'giu')
/** Every number in a text, as people write them: ₹1,00,000, 1.5 lakh, 5k, 5 వేలు. `slack` is how far rounding may have moved it. */
export function numbersIn(text: string) {
  return [...plainDigits(text).normalize().matchAll(amounts)].map(([shown, currency, digits, unit]) => {
    const times = units.find(([word]) => word.test(unit ?? ''))?.[1] ?? 1
    const decimals = /\.(\d+)$/.exec(digits!)?.[1]!.length ?? 0
    return { shown: shown.trim(), value: Number(digits!.replaceAll(',', '')) * times, slack: (0.5 * times) / 10 ** decimals, small: !currency && times === 1 }
  })
}
