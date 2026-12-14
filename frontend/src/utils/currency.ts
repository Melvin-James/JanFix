export interface FormatPaiseToINROptions {
  alwaysShowDecimals?: boolean;
}

/**
 * Formats integer paise into Indian Rupee display strings without introducing
 * floating-point arithmetic into accounting logic.
 */
export function formatPaiseToINR(
  paise = 0,
  options?: FormatPaiseToINROptions
): string {
  const safePaise = Number.isFinite(paise) ? Math.trunc(paise) : 0;
  const sign = safePaise < 0 ? "-" : "";
  const absPaise = Math.abs(safePaise);
  const wholeRupees = Math.floor(absPaise / 100);
  const remPaise = absPaise % 100;

  const formattedWhole = wholeRupees.toLocaleString("en-IN");
  const showDecimals = Boolean(options?.alwaysShowDecimals) || remPaise !== 0;

  if (!showDecimals) {
    return `${sign}₹${formattedWhole}`;
  }

  return `${sign}₹${formattedWhole}.${String(remPaise).padStart(2, "0")}`;
}
