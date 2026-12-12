// Optional Edge integration test, independent of the app's dependencies.
// npm install --prefix .next/qrcheck --ignore-scripts playwright-core@1.66.0 mupdf@1.28.6 jsqr@1.4.0
// node --import tsx tests/qr-label-pdf.mjs
import { pathToFileURL } from "node:url";
import { buildSync } from "esbuild";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import model from "../shared/printing/qr-label.ts";
import view from "../shared/components/PrintQrLabel.tsx";

const dependencies = createRequire(
  new URL("../.next/qrcheck/package.json", import.meta.url),
);
const { chromium } = dependencies("playwright-core");
const jsQR = dependencies("jsqr");
const mupdf = (await import(pathToFileURL(dependencies.resolve("mupdf")).href))
  .default;
const { prepareLabel, labelCss } = model;
const expected =
  (process.env.NEXT_PUBLIC_SITE_URL || "https://mygreenhouses.ir").replace(
    /\/$/,
    "",
  ) + "/public/scan/orders/12345";

function scanCopies(pdf, label, captionCells) {
  const doc = mupdf.Document.openDocument(pdf, "application/pdf");
  assert.equal(doc.countPages(), 1);
  const page = doc.loadPage(0);
  const [, , width, height] = page.getBounds();
  // Chromium rounds page sizes to device units.
  assert.ok(Math.abs((width * 25.4) / 72 - label.width) < 0.3);
  assert.ok(Math.abs((height * 25.4) / 72 - label.height) < 0.3);
  const pix = page.toPixmap(
    mupdf.Matrix.scale(203 / 72, 203 / 72),
    mupdf.ColorSpace.DeviceRGB,
    true,
  );
  const pixels = pix.getPixels();
  const dots = (mm) => Math.round((mm * 203) / 25.4);
  const size = dots(label.side);
  for (const { x, y } of label.positions) {
    const data = new Uint8ClampedArray(size * size * 4);
    for (let row = 0; row < size; row++) {
      const offset = ((dots(y) + row) * pix.getWidth() + dots(x)) * 4;
      data.set(pixels.subarray(offset, offset + size * 4), row * size * 4);
    }
    assert.equal(
      jsQR(data, size, size)?.data,
      expected,
      `QR at ${x},${y} on ${label.width} × ${label.height}`,
    );
  }
  // For the reported label, check that both halves of each caption actually
  // have ink after rendering at the printer resolution (also in raster mode).
  if (label.lines[0] === "ORD-0002") {
    const { x } = label.positions[0];
    const captions = captionCells[0];
    assert.equal(captions.length, label.lines.length);
    const left = dots(x);
    const right = dots(x + label.side);
    for (let i = 0; i < label.lines.length; i++) {
      const rowStart = dots(captions[i].top);
      const rowEnd = dots(captions[i].bottom) - 1;
      for (const [from, through] of [
        [rowStart, rowStart + 3],
        [rowEnd - 3, rowEnd],
      ]) {
        let ink = 0;
        for (let row = from; row <= through; row++) {
          for (let col = left; col < right; col++) {
            if (pixels[4 * (row * pix.getWidth() + col)] < 160) ink++;
          }
        }
        assert.ok(ink > 8, "Missing caption ink: " + label.lines[i]);
      }
    }
  }
  pix.destroy();
  page.destroy();
  doc.destroy();
}

async function verify(page, label) {
  const html = renderToStaticMarkup(
    createElement(view.default, { label, labelRef: null }),
  );
  await page.setContent(
    `<!doctype html><style>${labelCss(label)}</style>${html}`,
  );
  const { texts, boxes, captionCells } = await page.evaluate(() => ({
    texts: Array.from(
      document.querySelectorAll("text,[data-caption]"),
      (t) => (t.getBoundingClientRect().width * 25.4) / 96,
    ),
    captionCells: Array.from(document.querySelectorAll("svg > g"), (cell) => {
      const qr = cell.querySelector("[data-qr]").getBoundingClientRect();
      return Array.from(
        cell.querySelectorAll("path[data-caption]"),
        (caption) => {
          const ink = caption.getBoundingClientRect();
          return {
            top: (ink.top * 25.4) / 96,
            bottom: (ink.bottom * 25.4) / 96,
            width: (ink.width * 25.4) / 96,
            qrBottom: (qr.bottom * 25.4) / 96,
          };
        },
      );
    }),
    boxes: Array.from(document.querySelectorAll("svg svg"), (e) => {
      const { x, y, width, height } = e.getBoundingClientRect();
      return [x, y, width, height].map((n) => (n * 25.4) / 96);
    }),
  }));
  assert.equal(texts.length, label.positions.length * label.lines.length);
  assert.ok(texts.every((n) => n > 0 && n <= label.side));
  for (const [i, { x, y }] of label.positions.entries()) {
    const target = [x, y, label.side, label.side];
    assert.ok(target.every((n, j) => Math.abs(boxes[i][j] - n) < 0.02));
    for (const ink of captionCells[i]) {
      assert.ok(
        ink.top - ink.qrBottom >= (4 * label.side) / label.extent - 0.02,
      );
      assert.ok(ink.bottom <= y + label.cellHeight + 0.02);
      assert.ok(ink.width <= label.side);
      if (label.width === 60 && label.height === 40 && label.side === 10)
        assert.ok(Math.abs(ink.bottom - ink.top - (8 * 25.4) / 203) < 0.02);
    }
  }
  scanCopies(await page.pdf({ preferCSSPageSize: true }), label, captionCells);
  if (
    label.width === 60 &&
    label.height === 40 &&
    label.positions.length <= 10
  ) {
    await page.addScriptTag({ content: thermalBundle });
    const resolution = await page.evaluate(async (data) => {
      await window.thermal.prepareThermalImage(document, data);
      const img = document.querySelector("img");
      return [img.naturalWidth, img.naturalHeight];
    }, label);
    assert.deepEqual(resolution, [959, 639]);
    // Let the document supply the page size, even for thermal printing.
    scanCopies(
      await page.pdf({ preferCSSPageSize: true }),
      label,
      captionCells,
    );
    thermalDocuments++;
    thermalCopies += label.positions.length;
  }
}

const thermalBundle = buildSync({
  entryPoints: ["shared/printing/thermal-label.ts"],
  bundle: true,
  write: false,
  define: { "process.env.NEXT_PUBLIC_SITE_URL": "undefined" },
  globalName: "thermal",
  format: "iife",
}).outputFiles[0].text;
let thermalDocuments = 0,
  thermalCopies = 0;
const browser = await chromium.launch({ channel: "msedge" });
try {
  const page = await browser.newPage();
  const widths = await page.evaluate((font) => {
    const c = document.createElement("canvas").getContext("2d");
    c.font = "bold 100px " + font;
    return Object.fromEntries(
      ["A123 (R)", "P-42", "ORD-0002", "P-12345"].map((t) => [
        t,
        c.measureText(t).width / 100,
      ]),
    );
  }, model.LABEL_FONT);
  let documents = 0,
    copies = 0;
  const papers = [
    "101.6mm 152.4mm",
    "40mm 40mm",
    "60mm 40mm",
    "15mm 15mm",
    "30mm 30mm",
    "40mm 30mm",
    "100mm 150mm",
    "50mm 25mm",
    "40mm 60mm",
    "25mm 15mm",
    "20mm 20mm",
    "10mm 10mm",
  ];
  for (const personCode of [undefined, "P-42"]) {
    for (const paper of papers) {
      for (
        let count = 1;
        count <= (paper === model.DEFAULT_LABEL ? 15 : 4);
        count++
      ) {
        for (const qrSize of count === 1
          ? ["full", "10mm", "20mm", "30mm", "60mm"]
          : ["full"]) {
          const { label, error } = prepareLabel({
            measureEm: (t) => widths[t],
            paper,
            count,
            qrSize,
            orderId: 12345,
            orderCode: "A123",
            plantType: "rootstock",
            personCode,
          });
          if (paper === "10mm 10mm") {
            if (count === 1 && ["10mm", "full"].includes(qrSize))
              assert.ok(label, error);
            else assert.ok(error);
          }
          if (qrSize === "full" && ["40mm 40mm", "60mm 40mm"].includes(paper))
            assert.ok(label, error);
          if (!label) continue;
          await verify(page, label);
          documents++;
          copies += count;
        }
      }
    }
  }
  for (const personCode of [undefined, "P-12345"]) {
    const { label, error } = prepareLabel({
      measureEm: (t) => widths[t],
      paper: model.DEFAULT_LABEL,
      count: 1,
      qrSize: model.DEFAULT_QR_SIZE,
      orderId: 12345,
      orderCode: "ORD-0002",
      plantType: "",
      personCode,
    });
    assert.ok(label, error);
    await verify(page, label);
    documents++;
    copies++;
  }
  console.log({ documents, copies, thermalDocuments, thermalCopies });
} finally {
  await browser.close();
}
