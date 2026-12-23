// Presentation only: these labels do not parse, validate or filter catalogue prices.
export function priceFilterSummary(minimum: string, maximum: string): string {
  const money = (value: string) => new Intl.NumberFormat("en-NG", {
    style: "currency", currency: "NGN", minimumFractionDigits: 0, maximumFractionDigits: 2,
  }).format(Number(value))
  if (minimum && maximum) return `${money(minimum)} to ${money(maximum)}`
  if (minimum) return `From ${money(minimum)}`
  if (maximum) return `Up to ${money(maximum)}`
  return "Any price"
}
