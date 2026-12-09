const persianDigits = "۰۱۲۳۴۵۶۷۸۹";
const arabicDigits = "٠١٢٣٤٥٦٧٨٩";

export function toLatinDigits(value: string) {
  return value.replace(/[۰-۹٠-٩]/g, (digit) =>
    String((persianDigits + arabicDigits).indexOf(digit) % 10),
  );
}

export function toPersianDigits(value: string | number | bigint) {
  return toLatinDigits(String(value)).replace(
    /[0-9]/g,
    (digit) => persianDigits[Number(digit)],
  );
}

// The same grouping separator must precede each complete group of three digits.
const numericInput =
  /^-?(?:(?:\d+|\d{1,3}([,٬ ])\d{3}(?:\1\d{3})*)(?:\.\d*)?|\.\d+)(?:e([+-]?\d+))?$/i;

export function normalizeNumericInput(value = "", decimalSeparator = "٫") {
  const text = toLatinDigits(value)
    .replace(/[\u061c\u200e\u200f]/g, "")
    .trim()
    .replace(/[\u00a0\u202f]/g, " ")
    .replace(/−/g, "-");
  if (!text) return "";

  const withDecimalPoint = (
    decimalSeparator ? text.replaceAll(decimalSeparator, ".") : text
  ).replace(/[٫。]/g, ".");
  const match = numericInput.exec(withDecimalPoint);
  if (!match || Math.abs(Number(match[2] ?? 0)) > 324) return null;

  const normalized = withDecimalPoint.replace(/[,٬ ]/g, "");
  return Number.isFinite(Number(normalized)) ? normalized : null;
}
