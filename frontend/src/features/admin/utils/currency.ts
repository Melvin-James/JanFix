export function formatPaiseToINR(paise = 0): string {
  const safePaise = Number.isFinite(paise) ? paise : 0;
  const hasFraction = safePaise % 100 !== 0;

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safePaise / 100);
}
