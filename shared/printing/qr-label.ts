import QRCode from "qrcode";
import { publicOrderUrl } from "../config/public-urls";

export const LABEL_SIZES = [
  { label: "۱۰ × ۱۰ میلی‌متر (مربعی کوچک)", value: "10mm 10mm" },
  { label: "۱۵ × ۱۵ میلی‌متر (مربعی)", value: "15mm 15mm" },
  { label: "۲۰ × ۲۰ میلی‌متر (مربعی)", value: "20mm 20mm" },
  { label: "۲۵ × ۲۵ میلی‌متر (مربعی استاندارد)", value: "25mm 25mm" },
  { label: "۳۰ × ۳۰ میلی‌متر (مربعی متوسط)", value: "30mm 30mm" },
  { label: "۳۵ × ۳۵ میلی‌متر", value: "35mm 35mm" },
  { label: "۴۰ × ۴۰ میلی‌متر (مربعی بزرگ)", value: "40mm 40mm" },
  { label: "۵۰ × ۵۰ میلی‌متر", value: "50mm 50mm" },
  { label: "۲۰ × ۱۰ میلی‌متر", value: "20mm 10mm" },
  { label: "۲۵ × ۱۵ میلی‌متر", value: "25mm 15mm" },
  { label: "۳۰ × ۲۰ میلی‌متر", value: "30mm 20mm" },
  { label: "۳۵ × ۲۵ میلی‌متر", value: "35mm 25mm" },
  { label: "۴۰ × ۲۰ میلی‌متر", value: "40mm 20mm" },
  { label: "۴۰ × ۳۰ میلی‌متر", value: "40mm 30mm" },
  { label: "۴۰ × ۶۰ میلی‌متر", value: "40mm 60mm" },
  { label: "۴۵ × ۳۰ میلی‌متر", value: "45mm 30mm" },
  { label: "۵۰ × ۲۵ میلی‌متر", value: "50mm 25mm" },
  { label: "۵۰ × ۳۰ میلی‌متر", value: "50mm 30mm" },
  { label: "۵۰ × ۴۰ میلی‌متر", value: "50mm 40mm" },
  { label: "۵۵ × ۳۰ میلی‌متر", value: "55mm 30mm" },
  { label: "۶۰ × ۳۰ میلی‌متر", value: "60mm 30mm" },
  { label: "۶۰ × ۴۰ میلی‌متر", value: "60mm 40mm" },
  { label: "۷۰ × ۴۰ میلی‌متر", value: "70mm 40mm" },
  { label: "۷۰ × ۵۰ میلی‌متر", value: "70mm 50mm" },
  { label: "۸۰ × ۵۰ میلی‌متر", value: "80mm 50mm" },
  { label: "۱۰۰ × ۵۰ میلی‌متر", value: "100mm 50mm" },
  { label: "۱۰۰ × ۸۰ میلی‌متر (بزرگ)", value: "100mm 80mm" },
  { label: "۱۰۰ × ۱۵۰ میلی‌متر (لیبل پستی)", value: "100mm 150mm" },
  { label: "۱۰۱٫۶ × ۱۵۲٫۴ میلی‌متر (۴ × ۶ اینچ)", value: "101.6mm 152.4mm" },
];
export const QR_LABEL_SIZES = [
  { label: "۱۰ × ۱۰ میلی‌متر", value: "10mm" },
  { label: "۲۰ × ۲۰ میلی‌متر", value: "20mm" },
  { label: "۳۰ × ۳۰ میلی‌متر", value: "30mm" },
  { label: "۴۰ × ۴۰ میلی‌متر", value: "40mm" },
  { label: "۵۰ × ۵۰ میلی‌متر", value: "50mm" },
  { label: "۶۰ × ۶۰ میلی‌متر", value: "60mm" },
  { label: "بزرگ‌ترین اندازه با متن (Full)", value: "full" },
];
export const PLANT_TYPE_OPTIONS = [
  { label: "—  (بدون انتخاب)", value: "" },
  { label: "گیاه پایه (Root Stock)", value: "rootstock" },
  { label: "پیوندک (Scion)", value: "scion" },
  { label: "نشاء پیوندی (Grafted)", value: "grafted" },
];

export const DOTS_PER_MM = 203 / 25.4;
export const LABEL_FONT = '"Segoe UI", Arial, sans-serif';
export const DEFAULT_QR_SIZE = "10mm";
export const DEFAULT_LABEL = "60mm 40mm";
export const SMALL_LABEL = "10mm 10mm";
const GAP = 2;
const layouts: Record<number, number[][]> = {
  1: [[1]],
  2: [[2], [1, 1]],
  3: [[3], [2, 1], [1, 1, 1]],
  4: [[2, 2], [4], [1, 1, 1, 1]],
};

export function maxLabelCount(paper: string) {
  return paper === DEFAULT_LABEL ? 15 : paper === SMALL_LABEL ? 1 : 4;
}

function rowOptions(count: number) {
  if (count <= 4) return layouts[count];
  // Five columns per row on the 60 × 40 roll. Center shorter rows.
  const rows = Math.ceil(count / 5);
  const balanced = Array.from(
    { length: rows },
    (_, i) => Math.floor(count / rows) + (i < count % rows ? 1 : 0),
  );
  return count === 5 ? [balanced, [5]] : [balanced];
}

export type LabelInput = {
  orderId?: number;
  orderCode?: string | null;
  personCode?: string;
  plantType: string;
  paper: string;
  count: number;
  qrSize: string;
  arrangement?: string;
  measureEm: (line: string) => number;
};

export function prepareLabel({
  orderId,
  orderCode,
  personCode,
  plantType,
  paper,
  count,
  qrSize,
  arrangement = "auto",
  measureEm,
}: LabelInput) {
  if (
    !orderId ||
    !Number.isSafeInteger(orderId) ||
    orderId < 1 ||
    !orderCode?.trim() ||
    (personCode !== undefined && !personCode.trim())
  )
    return { error: "اطلاعات برچسب کامل نیست. سفارش و کدها را بررسی کنید." };
  if (!LABEL_SIZES.some((option) => option.value === paper))
    return { error: "اندازهٔ واقعی برچسب روی رول را انتخاب کنید." };
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > maxLabelCount(paper) ||
    !QR_LABEL_SIZES.some((option) => option.value === qrSize)
  )
    return { error: "تعداد یا اندازهٔ QR نامعتبر است." };
  const [width, height] = paper.split(" ").map((part) => parseFloat(part));
  const suffix =
    plantType === "rootstock"
      ? "R"
      : plantType === "scion"
        ? "S"
        : plantType === "grafted"
          ? "G"
          : "";
  const lines = [orderCode + (suffix ? " (" + suffix + ")" : "")];
  if (personCode !== undefined)
    lines.push(personCode.startsWith("G:") ? personCode : `G:${personCode}`);
  const small = paper === SMALL_LABEL;
  if (small && (count !== 1 || !["10mm", "full"].includes(qrSize)))
    return { error: "روی برچسب ۱۰×۱۰ فقط یک QR جا می‌شود." };
  if (small && qrSize === "10mm") lines.length = 0;
  const textEm = Math.max(0, ...lines.map(measureEm));
  // On 10 mm stock the quiet zone itself provides the edge clearance.
  const edge = small ? 0 : 1;
  const availableWidth = width - 2 * edge,
    availableHeight = height - 2 * edge;
  const fontSizes = small
    ? [lines.length === 2 ? 1.1875 : 1.25]
    : [1.875, 1.75, 1.625, 1.5, 1.375, 1.25];
  // Dense grids save space between cells, not inside the QR quiet zones.
  const dense = count > 10;
  const columnGap = dense ? 1.5 : GAP;
  const rowGap = dense ? 0.625 : GAP;
  const choices = rowOptions(count).flatMap((rows) => {
    const columns = Math.max(...rows);
    const cellLimit = (availableWidth - (columns - 1) * columnGap) / columns;
    const rowLimit =
      (availableHeight - (rows.length - 1) * rowGap) / rows.length;
    const fixed =
      count > 1 ? 10 : qrSize === "full" ? undefined : parseFloat(qrSize);
    for (const fontSize of fontSizes) {
      const lineHeight = dense ? 1.125 : small ? fontSize : fontSize * 1.125;
      const footer = lines.length * lineHeight;
      const side = fixed ?? Math.min(cellLimit, rowLimit - footer);
      const cellHeight = side + footer;
      if (side > cellLimit || cellHeight > rowLimit || side <= 0) continue;
      if (side < 15 && fontSize > 1.5) continue;
      if (textEm * fontSize + 0.25 > side) continue;
      return [{ rows, side, fontSize, lineHeight, cellHeight }];
    }
    return [];
  });
  const choice =
    arrangement === "auto"
      ? choices[0]
      : choices.find((c) => c.rows.join("+") === arrangement);
  if (!choice)
    return {
      error: small
        ? "کد برای این عرض طولانی است. گزینهٔ ۱۰×۱۰ بدون متن یا برچسب بزرگ‌تر را انتخاب کنید."
        : "کد خوانا و QR در این اندازه جا نمی‌شوند. یک QR بزرگ‌تر روی برچسب مناسب انتخاب کنید.",
    };
  const { rows, side, cellHeight, fontSize, lineHeight } = choice;
  const url = publicOrderUrl(orderId);
  let matrix: QRCode.BitMatrix;
  try {
    matrix = QRCode.create(url, { errorCorrectionLevel: "L" }).modules;
  } catch {
    return { error: "ساخت QR ممکن نشد. نشانی عمومی سفارش را بررسی کنید." };
  }
  // Use whole printer dots normally. The captioned 10 mm layout uses
  // fractional pitch only for matrices tested at 203 dpi (through version 3).
  const dots = Math.round(side * DOTS_PER_MM);
  const pitch = Math.floor(dots / (matrix.size + 8));
  const compact = small && lines.length > 0;
  if (pitch < 2 && (!compact || matrix.size > 29)) {
    const minimum = Math.ceil(((matrix.size + 8) * 2) / DOTS_PER_MM);
    return {
      error: `برای این لینک در ۲۰۳ dpi ضلع QR باید حداقل ${minimum} میلی‌متر باشد. یک QR با اندازهٔ بزرگ‌تر و برچسب متناسب انتخاب کنید.`,
    };
  }
  const path = [];
  for (let y = 0; y < matrix.size; y++) {
    for (let x = 0; x < matrix.size; x++) {
      if (!matrix.get(y, x)) continue;
      const start = x;
      while (x + 1 < matrix.size && matrix.get(y, x + 1)) x++;
      path.push(`M${start} ${y}h${x - start + 1}v1H${start}Z`);
    }
  }
  const extent = compact ? matrix.size + 8 : dots / pitch;
  const centeredTop =
    (height - rows.length * cellHeight - (rows.length - 1) * rowGap) / 2;
  // Dense cells put spare white space above the black modules. Center the ink
  // rather than just the boxes, with room for grid snapping at the top.
  const leadingWhite = side - ((matrix.size + 4) * side) / extent;
  const upwardShift = dense
    ? Math.min(
        Math.max(0, (leadingWhite - 1 / DOTS_PER_MM) / 2),
        centeredTop - 0.5,
      )
    : 0;
  const top = centeredTop - upwardShift;
  const positions = rows.flatMap((length, row) =>
    Array.from({ length }, (_, column) => ({
      x: (width - side + (2 * column - length + 1) * (side + columnGap)) / 2,
      y: top + row * (cellHeight + rowGap),
    })),
  );
  return {
    label: {
      width,
      height,
      side,
      lines,
      positions,
      cellHeight,
      fontSize,
      lineHeight,
      url,
      path: path.join(""),
      modules: matrix.size,
      extent,
      choices: choices.map(({ rows }) => rows.join("+")),
      baselines: lines.map(
        (_, i) =>
          side +
          (side === 10 ? 8 / DOTS_PER_MM : fontSize * 0.76) +
          i * lineHeight,
      ),
    },
  };
}

export type Label = NonNullable<ReturnType<typeof prepareLabel>["label"]>;
export function labelCss({ width, height }: Label) {
  return `@page { size: ${width}mm ${height}mm; margin: 0; }
    html,body { margin:0; padding:0; background:white }
    body > div { position:absolute; top:0; left:0; }`;
}
