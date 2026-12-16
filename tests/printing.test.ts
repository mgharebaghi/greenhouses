import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import OrderCertificate from "../features/orders/components/printing/OrderCertificate";
import {
  DEFAULT_LABEL,
  DEFAULT_QR_SIZE,
  DOTS_PER_MM,
  LABEL_SIZES,
  QR_LABEL_SIZES,
  prepareLabel,
  labelCss,
} from "../shared/printing/qr-label";
import type { OrderDetails } from "../features/orders/types/details";
import { dotCaption } from "../shared/printing/dot-caption";
import PrintQrLabel from "../shared/components/PrintQrLabel";
import FormFeedback from "../shared/components/FormFeedback";
import { renderSeedInfo, SeedTypePicker } from "../shared/components/SeedType";

test("seed type labels match between the picker and table, including legacy nulls", () => {
  const rootstock = {
    VarietyName: "Variety A",
    plant: { CommonName: "گوجه‌فرنگی" },
  };
  const picker = renderToStaticMarkup(
    createElement(SeedTypePicker, { value: false, onChange() {}, rootstock }),
  );
  const rootstockCell = renderToStaticMarkup(renderSeedInfo(false, rootstock));
  const scionCell = renderToStaticMarkup(renderSeedInfo(true, undefined));
  for (const html of [picker, rootstockCell]) {
    assert.match(html, /گیاه پایه.*\(Rootstock\)/);
    assert.match(html, /Variety A.*گوجه‌فرنگی/);
  }
  for (const html of [picker, scionCell])
    assert.match(html, /پیوندک.*\(Scion\)/);
  assert.match(picker, /type="radio"[^>]*aria-label="گیاه پایه"[^>]*checked/);
  assert.equal(renderSeedInfo(null, rootstock), "—");
});

test("form feedback stays absent until there is a message", () => {
  assert.equal(
    renderToStaticMarkup(createElement(FormFeedback, { message: null })),
    "",
  );
  assert.equal(
    renderToStaticMarkup(
      createElement(FormFeedback, {
        message: { status: "error", message: "" },
      }),
    ),
    "",
  );
  const html = renderToStaticMarkup(
    createElement(FormFeedback, {
      message: { status: "error", message: "تکمیل این فیلد الزامی است." },
    }),
  );
  assert.match(html, /role="alert"/);
  assert.match(html, /تکمیل این فیلد الزامی است/);
});

test("order certificate keeps A4 dimensions, order and customer information after extraction", () => {
  const order: OrderDetails = {
    ID: 1,
    OrderCode: "A<7",
    OrderDate: "2026-10-11",
    OrderCount: 250,
    CustomerID: 1,
    SupplierID: null,
    ProjectManager: null,
    RootstockID: null,
    ScionID: null,
    customer: {
      FirstName: "علی",
      LastName: "احمدی",
      NationalCode: "1234567890",
    },
    projectManager: null,
    supplier: null,
    rootstockPackage: null,
    scionPackage: null,
  };
  const html = renderToStaticMarkup(
    createElement(OrderCertificate, {
      certificateRef: null,
      fullData: order,
      qrUrl: "https://mygreenhouses.ir/public/scan/orders/1",
    }),
  );
  assert.match(html, /width:210mm/);
  assert.match(html, /height:297mm/);
  assert.match(html, /علی احمدی/);
  assert.match(html, /A&lt;7/);
  assert.match(html, /بذر پایه/);
  assert.match(html, /بذر پیوندک/);
  assert.doesNotThrow(() =>
    renderToStaticMarkup(
      createElement(OrderCertificate, {
        certificateRef: null,
        fullData: null,
        qrUrl: "#",
      }),
    ),
  );
});

const sample = {
  measureEm: (line: string) => (line.includes("پیوندزن") ? 8 : 4),
  orderId: 12345,
  orderCode: "A<7",
  plantType: "rootstock",
  paper: "40mm 30mm",
  count: 1,
  qrSize: "full",
};

for (const personCode of [undefined, "P-42"]) {
  const kind = personCode ? "worker" : "order";
  test(`${kind}: one balanced label with 1–4 copies, text and quiet zones`, () => {
    for (const paper of [
      "40mm 40mm",
      "60mm 40mm",
      "100mm 150mm",
      "100mm 50mm",
    ]) {
      for (const count of [1, 2, 3, 4]) {
        const result = prepareLabel({ ...sample, paper, count, personCode });
        const l = result.label;
        assert.ok(l, result.error);
        assert.equal(
          l.url,
          (
            process.env.NEXT_PUBLIC_SITE_URL || "https://mygreenhouses.ir"
          ).replace(/\/$/, "") + "/public/scan/orders/12345",
        );
        assert.equal(l.positions.length, count);
        assert.ok(l.extent - l.modules >= 8);
        if (count > 1) assert.equal(l.side, 10);
        assert.equal(l.lines.length, personCode ? 2 : 1);
        const css = labelCss(l);
        assert.equal(css.match(/@page/g)?.length, 1);
        assert.ok(css.includes(`size: ${paper};`));
        assert.doesNotMatch(css, /A4/i);
        const html = renderToStaticMarkup(
          createElement(PrintQrLabel, { labelRef: null, label: l }),
        );
        assert.equal(html.match(/data-qr=/g)?.length, count);
        assert.equal(
          html.match(/data-caption=/g)?.length,
          count * l.lines.length,
        );
        assert.equal(html.match(/>A&lt;7 \(R\)<\/text>/g)?.length, count);
        if (personCode)
          assert.equal(
            html.match(/(?:>G:P-42<\/text>|aria-label="G:P-42")/g)?.length,
            count,
          );
        const xs = l.positions.map((p) => p.x),
          ys = l.positions.map((p) => p.y);
        assert.equal(Math.min(...xs) + Math.max(...xs) + l.side, l.width);
        assert.ok(
          Math.abs(
            Math.min(...ys) + Math.max(...ys) + l.cellHeight - l.height,
          ) < 1e-8,
        );
        for (const [i, p] of l.positions.entries()) {
          assert.ok(
            p.x >= 1 &&
              p.y >= 1 &&
              p.x + l.side <= l.width - 1 &&
              p.y + l.cellHeight <= l.height - 1 &&
              l.side < l.baselines[0] &&
              l.fontSize >= 1.5,
          );
          for (const other of l.positions.slice(i + 1))
            assert.ok(
              Math.abs(p.x - other.x) >= l.side + 2 ||
                Math.abs(p.y - other.y) >= l.cellHeight + 2,
            );
        }
        if (count > 1)
          assert.ok(
            prepareLabel({ ...sample, personCode, count, paper: "10mm 10mm" })
              .error,
          );
      }
    }
  });
}
test("presets validate sizes, density and missing data without shrinking", () => {
  for (const { value: paper } of LABEL_SIZES)
    assert.match(paper, /^\d+(?:\.\d+)?mm \d+(?:\.\d+)?mm$/);
  for (const { value: qrSize } of QR_LABEL_SIZES.slice(0, -1)) {
    assert.equal(
      prepareLabel({ ...sample, qrSize, paper: "100mm 150mm" }).label?.side,
      parseInt(qrSize),
    );
  }
  assert.equal(
    prepareLabel({ ...sample, paper: "101.6mm 152.4mm" }).label?.width,
    101.6,
  );
  for (const invalid of [
    { orderId: 0 },
    { personCode: "" },
    { orderCode: null },
    { paper: "auto" },
    { paper: "A4" },
    { count: 5 },
    { count: 0 },
    { qrSize: "30mm" },
    { qrSize: "1mm" },
  ])
    assert.ok(prepareLabel({ ...sample, ...invalid }).error);
  assert.deepEqual(
    prepareLabel({ ...sample, count: 3 }).label?.positions.map((p) => p.x),
    [3, 15, 27],
  );
  assert.deepEqual(
    prepareLabel({
      ...sample,
      count: 3,
      paper: "30mm 30mm",
    }).label?.positions.map((p) => p.x),
    [4, 16, 10],
  );
  assert.equal(
    prepareLabel({
      ...sample,
      count: 4,
      paper: "100mm 80mm",
      arrangement: "1+1+1+1",
    }).label?.positions[3].x,
    45,
  );
});

test("smallest fitting order label keeps a bold order caption below the 10 mm QR", () => {
  const { label } = prepareLabel({
    ...sample,
    paper: "15mm 15mm",
    qrSize: "10mm",
  });
  assert.ok(label);
  assert.equal(label.side, 10);
  assert.equal(label.fontSize, 1.5);
  assert.ok(label.baselines[0] > 10 && label.baselines[0] < label.cellHeight);
  assert.ok(
    prepareLabel({ ...sample, measureEm: () => 10, paper: "15mm 15mm" }).error,
  );
  assert.ok(
    prepareLabel({
      ...sample,
      paper: "30mm 20mm",
      count: 4,
      personCode: "P-42",
    }).error,
  );
});

test("compact captions stay within each QR and outside its quiet zone", () => {
  for (const personCode of [undefined, "P-42"]) {
    const { label } = prepareLabel({
      ...sample,
      paper: "40mm 40mm",
      personCode,
      count: 4,
    });
    assert.ok(label);
    assert.deepEqual(
      label.lines,
      personCode ? ["A<7 (R)", "G:P-42"] : ["A<7 (R)"],
    );
    assert.equal(label.positions[1].x - label.positions[0].x, 12);
    assert.ok(label.fontSize <= 1.5);
    assert.ok(
      label.baselines[0] > label.side && label.baselines[0] - label.side < 1.2,
    );
    for (const line of label.lines)
      assert.ok(sample.measureEm(line) * label.fontSize <= label.side);
  }
  assert.ok(
    prepareLabel({
      ...sample,
      count: 2,
      paper: "100mm 150mm",
      measureEm: () => 8,
    }).error,
  );
});

test("10 mm stock accepts one captioned or full-bleed QR and preserves the payload", () => {
  for (const personCode of [undefined, "P-42"]) {
    const input = { ...sample, paper: "10mm 10mm", personCode };
    const { label } = prepareLabel(input);
    const exact = prepareLabel({ ...input, qrSize: "10mm" }).label;
    assert.ok(label && exact);
    assert.equal(label.side, personCode ? 7.625 : 8.75);
    assert.equal(label.lines.length, personCode ? 2 : 1);
    assert.equal(label.cellHeight, 10);
    assert.ok(label.baselines.at(-1)! < 10);
    assert.equal(label.extent - label.modules, 8);
    assert.equal(exact.side, 10);
    assert.equal(exact.lines.length, 0);
    assert.equal(label.url, exact.url);
    assert.equal(label.path, exact.path);
    assert.ok(prepareLabel({ ...input, qrSize: "20mm" }).error);
    assert.ok(prepareLabel({ ...input, measureEm: () => 10 }).error);
  }
});

test("60 by 40 roll prefixes only the worker caption", () => {
  assert.equal(DEFAULT_LABEL, "60mm 40mm");
  for (const personCode of [undefined, "G-004"]) {
    const { label } = prepareLabel({
      ...sample,
      orderCode: "O-001",
      plantType: "",
      personCode,
      paper: DEFAULT_LABEL,
      qrSize: "10mm",
    });
    assert.ok(label);
    assert.deepEqual(
      label.lines,
      personCode ? ["O-001", "G:G-004"] : ["O-001"],
    );
    assert.equal(label.side, 10);
    assert.equal(label.positions[0].x, 25);
  }
});

test("10 mm codes use whole dots and retain their original text on both labels", () => {
  assert.equal(DEFAULT_QR_SIZE, "10mm");
  for (const personCode of [undefined, "P-12345"]) {
    const { label } = prepareLabel({
      ...sample,
      orderCode: "ORD-0002",
      paper: DEFAULT_LABEL,
      qrSize: DEFAULT_QR_SIZE,
      personCode,
      measureEm: () => 6.52,
    });
    assert.ok(label);
    const html = renderToStaticMarkup(
      createElement(PrintQrLabel, { labelRef: null, label }),
    );
    assert.equal(html.match(/data-qr=/g)?.length, 1);
    assert.equal(html.match(/data-caption=/g)?.length, label.lines.length);
    assert.equal(label.side, 10);
    assert.equal(label.extent, 40);
    for (const [index, line] of label.lines.entries()) {
      const glyphs = dotCaption(line, 80, 8, index === 1);
      assert.ok(glyphs && glyphs.width <= 78);
      assert.ok(html.includes('aria-label="' + line + '"'));
    }
  }
  assert.equal(dotCaption("کد۱۲۳", 80), null);
  assert.equal(dotCaption("abc", 80), null);
  const tall = dotCaption("0", 80, 10);
  assert.ok(tall);
  assert.match(tall.path, /M\d+ 0h/);
  assert.match(tall.path, /M\d+ 9h/);
  assert.equal(dotCaption("123456789012345", 80), null);
});

test("60 by 40 holds up to fifteen 10 mm codes including their captions", () => {
  for (const personCode of [undefined, "P-42"]) {
    for (let count = 5; count <= 15; count++) {
      const { label } = prepareLabel({
        ...sample,
        personCode,
        paper: DEFAULT_LABEL,
        count,
      });
      assert.ok(label);
      assert.equal(label.positions.length, count);
      assert.equal(label.side, 10);
      if (count === 15) {
        assert.deepEqual(
          label.positions.slice(0, 5).map(({ x }) => x),
          [2, 13.5, 25, 36.5, 48],
        );
        const bottom =
          label.height - (label.positions.at(-1)!.y + label.cellHeight);
        assert.ok(bottom > label.positions[0].y);
        assert.ok(bottom >= (personCode ? 1.5 : 3));
      }
      for (const [i, p] of label.positions.entries()) {
        assert.ok(
          p.x >= 1 &&
            p.x <= 49 &&
            p.y >= (count > 10 ? 0.5 : 1) &&
            p.y + label.cellHeight <= 39,
        );
        assert.ok(label.baselines.at(-1)! <= label.cellHeight);
        for (const q of label.positions.slice(i + 1))
          assert.ok(
            Math.abs(p.x - q.x) >= (count > 10 ? 11.5 : 12) ||
              Math.abs(p.y - q.y) >= label.cellHeight + 0.5,
          );
      }
    }
    assert.ok(
      prepareLabel({ ...sample, personCode, paper: DEFAULT_LABEL, count: 16 })
        .error,
    );
  }
});

test("worker prefix is idempotent and never changes the QR or order caption", () => {
  for (const count of [1, 4, 12, 15]) {
    const input = { ...sample, paper: DEFAULT_LABEL, qrSize: "10mm", count };
    const order = prepareLabel(input).label;
    assert.ok(order);
    assert.deepEqual(order.lines, ["A<7 (R)"]);
    for (const personCode of ["001025", "G:001025"]) {
      const worker = prepareLabel({ ...input, personCode }).label;
      assert.ok(worker);
      assert.deepEqual(worker.lines, ["A<7 (R)", "G:001025"]);
      assert.equal(worker.url, order.url);
      assert.equal(worker.path, order.path);
      const caption = dotCaption(
        worker.lines[1],
        Math.round(worker.side * DOTS_PER_MM),
        8,
        true,
      );
      assert.ok(caption);
    }
  }
});
