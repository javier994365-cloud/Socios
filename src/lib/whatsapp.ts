export function normalizeWhatsappPhone(value: string | null | undefined) {
  const raw = value?.trim() ?? "";
  let digits = raw.replace(/\D/g, "");
  const hasInternationalPrefix = raw.startsWith("+") || digits.startsWith("00");
  if (digits.startsWith("00")) digits = digits.slice(2);

  if (digits.startsWith("54")) {
    digits = digits.slice(2);
  } else if (hasInternationalPrefix) {
    return null;
  } else {
    digits = digits.replace(/^0/, "");
  }

  if (digits.startsWith("9")) digits = digits.slice(1);
  digits = digits.replace(/^0/, "");
  digits = digits.replace(/^(\d{2,4})15(?=\d{6,8}$)/, "$1");
  if (!/^(?:11|[23]\d)\d{8}$/.test(digits)) return null;

  return `549${digits}`;
}
