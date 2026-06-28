export function numberWithCommas(value: number): string {
  return new Intl.NumberFormat("zh-CN").format(value);
}

export function usdRange(min: number, max: number): string {
  const fmt = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
  return `${fmt.format(min)} - ${fmt.format(max)}`;
}

export function compactPeople(value: number): string {
  if (value >= 100000000) {
    return `${(value / 100000000).toFixed(2)}亿`;
  }
  if (value >= 10000) {
    return `${(value / 10000).toFixed(1)}万`;
  }
  return numberWithCommas(value);
}
