"use client";
import { Select } from "antd";
import { QrcodeOutlined } from "@ant-design/icons";
import { useMemo, useRef, useState, useLayoutEffect } from "react";
import { useReactToPrint } from "react-to-print";
import {
  DEFAULT_LABEL,
  maxLabelCount,
  DEFAULT_QR_SIZE,
  SMALL_LABEL,
  LABEL_FONT,
  LABEL_SIZES,
  QR_LABEL_SIZES,
  PLANT_TYPE_OPTIONS,
  prepareLabel,
  labelCss,
  type LabelInput,
} from "../printing/qr-label";
import { prepareThermalImage } from "../printing/thermal-label";
import GreenhouseButton from "./GreenhouseButton";
import PrintQrLabel from "./PrintQrLabel";

type Props = Pick<LabelInput, "orderId" | "orderCode" | "personCode"> & {
  tablet?: boolean;
};

function measureEm(text: string) {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return Infinity;
  context.font = "bold 100px " + LABEL_FONT;
  return context.measureText(text).width / 100;
}

export default function QrLabelControls({
  orderId,
  orderCode,
  personCode,
  tablet,
}: Props) {
  const [paper, setPaper] = useState(DEFAULT_LABEL);
  const small = paper === SMALL_LABEL;
  const [count, setCount] = useState(1);
  const [qrSize, setQrSize] = useState(DEFAULT_QR_SIZE);
  const [plantType, setPlantType] = useState("");
  const [arrangement, setArrangement] = useState("auto");
  const ref = useRef<HTMLDivElement>(null);
  const [tooWide, setTooWide] = useState(false);
  const [failed, setFailed] = useState(false);
  const { label, error } = useMemo(
    () =>
      prepareLabel({
        measureEm,
        orderId,
        orderCode,
        personCode,
        paper,
        count,
        qrSize,
        plantType,
        arrangement,
      }),
    [
      orderId,
      orderCode,
      personCode,
      paper,
      count,
      qrSize,
      plantType,
      arrangement,
    ],
  );
  useLayoutEffect(() => {
    if (!label || !ref.current) return;
    const texts = Array.from(ref.current.querySelectorAll("text"));
    setTooWide(texts.some((text) => text.getComputedTextLength() > label.side));
  }, [label]);

  const title =
    personCode === undefined
      ? `Order-Label-${orderCode}`
      : `Worker-Label-${personCode}`;
  const [raster, setRaster] = useState(false);
  const css = label ? labelCss(label) : "";
  const printFrame = useReactToPrint({
    contentRef: ref,
    ignoreGlobalStyles: true,
    pageStyle: css,
    documentTitle: title,
    print:
      raster && count <= 10
        ? async (frame) => {
            const doc = frame.contentDocument;
            const win = frame.contentWindow;
            if (!doc || !win || !label) throw new Error("Missing label");
            doc.title = title;
            await prepareThermalImage(doc, label);
            win.focus();
            win.print();
          }
        : undefined,
    onPrintError: () => setFailed(true),
  });
  function print() {
    setFailed(false);
    const source = ref.current;
    if (
      !label ||
      tooWide ||
      !source ||
      source.querySelectorAll("[data-qr]").length !== count ||
      source.querySelectorAll("text,[data-caption]").length !==
        label.lines.length * count
    ) {
      setFailed(true);
      return;
    }
    // Android tablets use a top-level document for the system print dialog.
    const popup = tablet ? window.open("", "_blank") : null;
    if (!popup) {
      printFrame();
      return;
    }
    try {
      popup.opener = null;
      const doc = popup.document;
      doc.title = title;
      doc.documentElement.dir = "rtl";
      const style = doc.createElement("style");
      style.textContent = css;
      doc.head.append(style);
      doc.body.append(doc.importNode(source, true));
      popup.requestAnimationFrame(() =>
        popup.requestAnimationFrame(() => {
          popup.focus();
          popup.print();
        }),
      );
    } catch {
      popup.close();
      printFrame();
    }
  }
  return (
    <div className="w-full rounded-2xl border border-slate-100 bg-slate-50/50 p-3">
      <div className="mb-2 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 [&>label]:min-w-0">
        <label className="flex flex-col gap-1 text-xs">
          نوع گیاه
          <Select
            value={plantType}
            onChange={setPlantType}
            options={PLANT_TYPE_OPTIONS}
            size="middle"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          اندازهٔ رول (عرض × ارتفاع)
          <Select
            placeholder="اندازهٔ رول را انتخاب کنید"
            value={paper}
            onChange={(value) => {
              setPaper(value);
              if (count > maxLabelCount(value)) setCount(1);
              if (value === DEFAULT_LABEL) setQrSize(DEFAULT_QR_SIZE);
              if (value === SMALL_LABEL) {
                setCount(1);
                setQrSize("full");
              }
              setArrangement("auto");
            }}
            options={LABEL_SIZES}
            showSearch
            optionFilterProp="label"
            popupMatchSelectWidth={false}
            size="middle"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          تعداد QR روی یک برچسب
          <Select
            disabled={small}
            value={count}
            options={Array.from(
              { length: maxLabelCount(paper) },
              (_, i) => i + 1,
            ).map((value) => ({
              value,
              label: value.toLocaleString("fa-IR"),
            }))}
            onChange={(value) => {
              setCount(value);
              setArrangement("auto");
            }}
            size="middle"
          />
        </label>
        {count === 1 ? (
          <label className="flex flex-col gap-1 text-xs">
            اندازهٔ QR با حاشیه
            <Select
              value={qrSize}
              onChange={setQrSize}
              options={
                small
                  ? [
                      { label: "QR همراه کد", value: "full" },
                      { label: "QR تمام ۱۰×۱۰، بدون متن", value: "10mm" },
                    ]
                  : QR_LABEL_SIZES
              }
              popupMatchSelectWidth={false}
              size="middle"
            />
          </label>
        ) : (
          <label className="flex flex-col gap-1 text-xs">
            چیدمان QRهای ۱۰×۱۰ میلی‌متری
            <Select
              value={arrangement}
              onChange={setArrangement}
              options={[
                { value: "auto", label: "خودکار" },
                ...(label?.choices ?? []).map((value) => ({
                  value,
                  label: `ردیف‌ها از بالا: ${value.split("+").join("، ")}`,
                })),
              ]}
              size="middle"
            />
          </label>
        )}
      </div>
      {label && (
        <>
          <div className="text-center text-xs">
            پیش‌نمایش •{" "}
            <bdi dir="ltr">
              {label.width} × {label.height} mm
            </bdi>{" "}
            • ضلع QR با حاشیه {label.side} میلی‌متر
          </div>
          <div className="my-3 overflow-auto" dir="ltr">
            <div className="mx-auto w-fit border border-slate-300">
              <PrintQrLabel label={label} labelRef={ref} />
            </div>
          </div>
        </>
      )}
      {(error || tooWide || failed) && (
        <p role="alert" className="text-sm text-red-700">
          {error ||
            (tooWide
              ? "متن از QR عریض‌تر است. یک QR بزرگ‌تر انتخاب کنید."
              : "چاپ آماده نشد. دوباره تلاش کنید.")}
        </p>
      )}
      {small && label && label.side < 10 && (
        <p className="text-xs leading-6 text-slate-600">
          برای جا شدن کد، QR کوچک‌تر از ۱۰ میلی‌متر است. قبل از چاپ چند نسخه، یک
          نمونه را اسکن کنید. برای بزرگ‌ترین QR گزینهٔ بدون متن را انتخاب کنید.
        </p>
      )}
      {!tablet && count <= 10 && (
        <label className="mt-3 flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={raster}
            onChange={(e) => setRaster(e.target.checked)}
          />
          چاپ به‌صورت تصویر (فقط اگر چاپ برداری مشکل دارد)
        </label>
      )}
      <details className="my-3 rounded-xl border border-orange-200 bg-orange-50 text-xs leading-6 text-orange-950 dark:border-orange-800 dark:bg-orange-950/30 dark:text-orange-100">
        <summary className="cursor-pointer rounded-xl px-3 py-2 font-bold focus-visible:outline-2 focus-visible:outline-orange-600">
          راهنمای تنظیم پرینتر
        </summary>
        <div className="space-y-1 px-3 pb-3">
          <p>
            در ویندوز این مسیر را باز کنید:{" "}
            <bdi dir="ltr">
              Settings → Bluetooth &amp; devices → Printers &amp; scanners →
              Honeywell PC42t plus (203 dpi) → Printing preferences
            </bdi>
            .
          </p>
          <ul className="list-disc space-y-0.5 ps-5">
            <li>
              <bdi dir="ltr">Page Setup → Stock → New</bdi>: اندازهٔ رول و
              اندازهٔ لیبل در سایت باید یکی باشد. برای لیبل ۶۰ × ۴۰ میلی‌متر،
              <bdi dir="ltr"> Width: 2.36 in</bdi> و{" "}
              <bdi dir="ltr">Height: 1.57 in</bdi>؛ برای رول برش‌خورده،{" "}
              <bdi dir="ltr">Die-Cut Labels</bdi>.
            </li>
            <li>
              <bdi dir="ltr">Graphics</bdi>: چاپ سیاه‌وسفید (
              <bdi dir="ltr">Monochrome</bdi>) و{" "}
              <bdi dir="ltr">Dithering: None</bdi>.
            </li>
            <li>
              <bdi dir="ltr">Options → Speed Settings</bdi>: تیک{" "}
              <bdi dir="ltr">Use Printer Speed Settings</bdi> را بردارید و{" "}
              <bdi dir="ltr">Print Speed</bdi> را روی{" "}
              <bdi dir="ltr">1.97 in/sec (50 mm/s)</bdi> بگذارید.
            </li>
          </ul>
        </div>
      </details>
      <GreenhouseButton
        text="چاپ برچسب (QR Code)"
        variant="primary"
        icon={<QrcodeOutlined />}
        fullWidth
        onClick={print}
        disabled={!label || tooWide}
      />
    </div>
  );
}
