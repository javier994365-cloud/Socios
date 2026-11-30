export const paymentPeriods = [
  { number: 1, label: "Enero - febrero" },
  { number: 2, label: "Marzo - abril" },
  { number: 3, label: "Mayo - junio" },
  { number: 4, label: "Julio - agosto" },
  { number: 5, label: "Septiembre - octubre" },
  { number: 6, label: "Noviembre - diciembre" },
] as const;

export function isPaymentYear(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 1900 && Number(value) <= 2200;
}

export function isDateOnly(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
