import type { TrayTypeRecord } from "../types/record";
import {
  normalizeNumericInput,
  toLatinDigits,
  toPersianDigits,
} from "@/shared/utils/digits";

const trayNames = [
  "سینی کاشت بذر (Seed Tray)",
  "سینی نشاء (Seedling Tray)",
  "سینی پلاگ (Plug Tray)",
  "سینی پیوند (Grafting Tray)",
  "سینی انتقال نشاء (Transplant Tray)",
  "سینی تکثیر قلمه (Cutting Tray)",
  "سینی تکثیر (Propagation Tray)",
];

const trayMaterials = [
  "پلی‌استایرن (PS)",
  "پلی‌پروپیلن (PP)",
  "پلی‌استایرن منبسط‌شده یا یونولیت (EPS)",
  "پلی‌اتیلن ترفتالات (PET)",
  "پلی‌استایرن مقاوم (HIPS)",
  "پلی‌اتیلن (PE)",
];

const trayHoleCounts = [
  12, 15, 18, 20, 21, 24, 28, 32, 40, 45, 48, 50, 54, 60, 64, 72, 77, 80, 84,
  96, 98, 104, 105, 120, 128, 144, 150, 162, 180, 200, 216, 240, 288, 384,
];

// Representative whole-cc cell volumes from manufacturer specifications, not a standard.
// Modiform: https://www.modiform.com/en/products/propagation-trays
// T.O. Plastics: https://www.toplastics.com/hubfs/Resources/Horticulture/TOPlastics_Horticultural-Containers-Catalog_2025.pdf#page=24
// Stuewe & Sons: https://stuewe.com/product-category/rediroot/
const trayHoleVolumesCc = [
  10, 13, 17, 23, 25, 28, 30, 36, 50, 58, 65, 80, 90, 118, 120, 181, 370, 421,
];

export function normalizeTraySearch(value: string) {
  return toLatinDigits(value.normalize("NFKC"))
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\s\u200c]+/g, " ")
    .trim()
    .toLowerCase();
}

function textOptions(values: readonly (string | null)[]) {
  const seen = new Set<string>();
  return values.flatMap((raw) => {
    const value = raw?.trim();
    if (!value) return [];
    const key = normalizeTraySearch(value);
    if (seen.has(key) || !key) return [];
    seen.add(key);
    return [{ value }];
  });
}

function numericOptions(values: readonly (number | null)[]) {
  return [...new Set(values.filter((value): value is number => value != null))]
    .sort((a, b) => a - b)
    .map((value) => ({ value: toPersianDigits(value) }));
}

export function trayTypeSuggestions(records: readonly TrayTypeRecord[]) {
  return {
    TrayTypeName: textOptions([
      ...trayNames,
      ...records.map((row) => row.TrayTypeName),
    ]),
    TrayMaterial: textOptions([
      ...trayMaterials,
      ...records.map((row) => row.TrayMaterial),
    ]),
    TrayHoleNumber: numericOptions([
      ...trayHoleCounts,
      ...records.map((row) => row.TrayHoleNumber),
    ]),
    TrayHoleVolume: numericOptions([
      ...trayHoleVolumesCc,
      ...records.map((row) => row.TrayHoleVolume),
    ]),
  };
}

export type TrayTypeSuggestions = ReturnType<typeof trayTypeSuggestions>;

export function parseTrayInteger(value?: string | null): number | null {
  const normalized = normalizeNumericInput(value ?? "");
  if (normalized === "") return null;
  if (normalized == null || !/^\d+$/.test(normalized)) return NaN;
  return Number(normalized);
}
