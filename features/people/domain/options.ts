import { toLatinDigits, toPersianDigits } from "@/shared/utils/digits";
import type { PersonChoice } from "../types/options";

export function nationalIdentifierLabel(legal: boolean | null) {
  if (legal == null) return "کد یا شناسهٔ ملی";
  return legal ? "شناسهٔ ملی" : "کد ملی";
}

export function personOptionLabel(person: PersonChoice) {
  const code = person.nationalCode?.trim();
  const identifier = nationalIdentifierLabel(person.legal);
  return code
    ? `${person.label} · ${identifier} ${toPersianDigits(code)}`
    : `${person.label} · بدون ${identifier}`;
}

function normalizeSearch(value: string) {
  return toLatinDigits(value.normalize("NFKC"))
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u064b-\u065f\u0670]/g, "")
    .replace(/\u200c/g, " ")
    .toLowerCase()
    .trim();
}

export function matchesPersonOption(search: string, label: string) {
  const text = normalizeSearch(label);
  return normalizeSearch(search)
    .split(/\s+/)
    .every((term) => text.includes(term));
}
