import assert from "node:assert/strict";
import { test } from "node:test";
import {
  matchesProductionOrder,
  productionOrderChoice,
} from "../features/orders/domain/options";
import {
  matchesPersonOption,
  personOptionLabel,
} from "../features/people/domain/options";
import { decimalToNumber, serializeData } from "../server/db/serialize";
import {
  publicOrderUrl,
  publicSeedPackageUrl,
} from "../shared/config/public-urls";
import { csvRows } from "../shared/exports/csv";
import { applyFieldErrors } from "../shared/forms/field-errors";
import {
  displayCell,
  filterAndSort,
  indexTableRows,
  paginationPages,
  visiblePage,
} from "../shared/table/data";

test("production order options search codes, customer, dates, quantities and seed varieties", () => {
  const choice = productionOrderChoice({
    ID: 12,
    OrderCode: "ORD-23",
    OrderDate: "2026-12-01T00:00:00.000Z",
    OrderCount: 1234,
    customerName: "شرکت کیمیای سبز",
    rootstockVariety: {
      VarietyName: "نمونه",
      plant: { CommonName: "خیار" },
    },
    scionVariety: null,
  });
  assert.equal(choice.label, "ORD-۲۳ · شرکت کیمیای سبز");
  assert.equal(choice.rootstock, "خیار / نمونه");
  for (const search of [
    "ord-٢۳",
    "كيمياي 1234",
    "پایه خيار",
    "۱۴۰۵/۰۹/۱۰",
    "2026-12-01",
  ]) {
    assert.ok(matchesProductionOrder(search, choice.searchText), search);
  }
  assert.equal(matchesProductionOrder("پیوندک", choice.searchText), false);
  assert.equal(
    productionOrderChoice({
      ID: 12,
      OrderCode: null,
      OrderDate: null,
      OrderCount: 0,
      customerName: null,
      rootstockVariety: null,
      scionVariety: null,
    }).label,
    "سفارش ۱۲",
  );
});

test("table filtering, stable sorting, and paging do not mutate source rows", () => {
  const rows = [
    { id: 1, name: "Rose", count: 0 },
    { id: 2, name: "Rose", count: 0 },
    { id: 3, name: "Basil", count: 4 },
  ];
  assert.deepEqual(
    filterAndSort(rows, "rose", "count", "asc").map((row) => row.id),
    [1, 2],
  );
  assert.deepEqual(
    filterAndSort(rows, "", "count", "desc").map((row) => row.id),
    [3, 1, 2],
  );
  assert.deepEqual(
    rows.map((row) => row.id),
    [1, 2, 3],
  );
  assert.equal(visiblePage(4, 5, 5), 1);
  assert.equal(visiblePage(1, 0, 10), 1);
  assert.equal(displayCell(0), 0);
  assert.equal(displayCell(false), "false");
  assert.equal(displayCell(null), "-");
});

test("table pagination shows short ranges and keeps the active and boundary pages accessible", () => {
  assert.deepEqual(paginationPages(2, 3), [1, 2, 3]);
  assert.deepEqual(paginationPages(1, 100), [1, 2, 3, 4, 5, "after", 100]);
  assert.deepEqual(paginationPages(40, 100), [
    1,
    "before",
    39,
    40,
    41,
    "after",
    100,
  ]);
  assert.deepEqual(paginationPages(100, 100), [
    1,
    "before",
    96,
    97,
    98,
    99,
    100,
  ]);
});

test("person choices show and find the right national identifier with mixed numeral and name input", () => {
  const natural = {
    id: 42,
    label: "علی کریمی",
    legal: false,
    nationalCode: "0012345678",
    personCode: "SITE-123",
  };
  const company = {
    id: 43,
    label: "شرکت نمونه",
    legal: true,
    nationalCode: "۰۰۲۳۴۵۶۷۸۹۱",
  };
  const personLabel = personOptionLabel(natural);
  const companyLabel = personOptionLabel(company);
  assert.equal(personLabel, "علی کریمی · کد ملی ۰۰۱۲۳۴۵۶۷۸");
  assert.equal(companyLabel, "شرکت نمونه · شناسهٔ ملی ۰۰۲۳۴۵۶۷۸۹۱");
  assert.equal(matchesPersonOption("علي ٠٠1٢", personLabel), true);
  assert.equal(matchesPersonOption("00234567891", companyLabel), true);
  assert.equal(matchesPersonOption("SITE-123", personLabel), false);
  assert.equal(
    personOptionLabel({ ...natural, nationalCode: null }),
    "علی کریمی · بدون کد ملی",
  );
});

test("table search finds related names, non-column values and Persian display equivalents", () => {
  const company = {
    id: 1,
    person: { firstName: "علی", lastName: "کریمی" },
    license: "00124",
    quantity: 0,
    date: "2026-11-15T00:00:00.000Z",
    barcode: "data:image/png;base64,c2VjcmV0",
  };
  const rows = [
    company,
    {
      ...company,
      id: 2,
      license: "00125",
      person: { firstName: "زهرا", lastName: "نمونه" },
      quantity: 4,
    },
  ];
  const index = indexTableRows(rows, (row) =>
    row.id === 1 ? ["شخصیت حقوقی"] : [],
  );
  for (const query of [" علي كريمي ", "۰۰۱۲۴", "کریمی ۰", "۱۴۰۵-۰۸-۲۴ حقوقی"])
    assert.deepEqual(
      filterAndSort(rows, query, null, null, index),
      [company],
      query,
    );
  assert.deepEqual(filterAndSort(rows, "c2VjcmV0", null, null, index), []);
});

test("CSV preserves selected values, zero and false without exporting relation objects", () => {
  assert.deepEqual(
    csvRows(
      [{ Name: "گل", Count: 0, Active: false, relation: { private: true } }],
      [
        { key: "Name", displayLabel: "نام" },
        { key: "Count", displayLabel: "تعداد" },
        { key: "Active", displayLabel: "فعال" },
      ],
    ),
    [{ Name: "گل", Count: 0, Active: false }],
  );
});

test("transport serialization preserves decimal zero and dates, and handles QR binary data", () => {
  const date = new Date("2026-10-11T00:00:00.000Z");
  assert.deepEqual(
    serializeData({
      date,
      amount: { toNumber: () => 0 },
      id: BigInt(12),
      qr: Buffer.from("qr"),
    }),
    {
      date: date.toISOString(),
      amount: 0,
      id: "12",
      qr: "data:image/png;base64,cXI=",
    },
  );
  assert.equal(decimalToNumber({ toNumber: () => 0 }), 0);
  assert.equal(decimalToNumber(null), null);
  assert.equal(
    serializeData(new Uint8Array([113, 114])),
    "data:image/png;base64,cXI=",
  );
});

test("field errors use Ant Design nested paths and ignore root-level errors", () => {
  const fields: unknown[] = [];
  applyFieldErrors(
    { setFields: (next) => fields.push(...next) },
    {
      status: "error",
      fieldErrors: { "WorkersLoss.0.LossPerWorker": ["خطا"], "": ["root"] },
    },
  );
  assert.deepEqual(fields, [
    { name: ["WorkersLoss", 0, "LossPerWorker"], errors: ["خطا"] },
  ]);
});

test("public QR URLs keep the existing route and origin", () => {
  assert.equal(
    publicOrderUrl(7),
    "https://mygreenhouses.ir/public/scan/orders/7",
  );
  assert.equal(
    publicSeedPackageUrl(9),
    "https://mygreenhouses.ir/public/scan/seed-package/9",
  );
});
