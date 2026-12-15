import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { z } from "zod";
import { greenhouseInputSchema } from "../features/greenhouses/schema";
import { growthStageInputSchema } from "../features/growth-stages/schema";
import { nurseryRoomInputSchema } from "../features/nursery-rooms/schema";
import { plantInputSchema } from "../features/plants/schema";
import { personInputSchema } from "../features/people/schema";
import { peopleReadDTO } from "../features/people/server/read-dto";
import { seedPackageInputSchema } from "../features/seed-packages/schema";
import { supplierInputSchema } from "../features/suppliers/schema";
import { warehouseInputSchema } from "../features/warehouses/schema";
import { createGraftingOperationSchema } from "../features/grafting/schema";
import { seedWarehousingInputSchema } from "../features/seed-warehousing/schema";
import {
  formatPersianDate,
  formatTehranTime,
  getTehranDay,
  pickerDateToISO,
  toCalendarDate,
} from "../shared/dates/calendar";
import {
  calendarDateSchema,
  parseInput,
  InputValidationError,
  sqlDecimal,
  sqlInteger,
} from "../shared/validation/input";
import { normalizeNumericInput, toPersianDigits } from "../shared/utils/digits";
import { normalizeIranianPhone } from "../shared/utils/phone";
import { Form, FormItem, InputNumber } from "../shared/components/FormControls";
import Pagination from "../shared/components/Pagination";
import {
  themeBootstrap,
  themeMediaQuery,
  themeStorageKey,
} from "../shared/theme/settings";

test("the pre-hydration theme honors stored choices and falls back to the system preference", () => {
  for (const [stored, systemDark, expected] of [
    ["dark", false, "dark"],
    ["light", true, "light"],
    ["system", true, "dark"],
    [null, false, "light"],
    ["invalid", true, "dark"],
    [undefined, true, "dark"],
  ] as const) {
    const classes = new Set([
      "existing-class",
      expected === "dark" ? "light" : "dark",
    ]);
    const root = {
      style: { colorScheme: "" },
      classList: {
        toggle: (name: string, enabled: boolean) =>
          enabled ? classes.add(name) : classes.delete(name),
      },
    };
    runInNewContext(themeBootstrap, {
      localStorage: {
        getItem: (key: string) => {
          assert.equal(key, themeStorageKey);
          if (stored === undefined) throw new Error("storage disabled");
          return stored;
        },
      },
      matchMedia: (query: string) => {
        assert.equal(query, themeMediaQuery);
        return { matches: systemDark };
      },
      document: { documentElement: root },
    });
    assert.deepEqual([...classes], ["existing-class", expected]);
    assert.equal(root.style.colorScheme, expected);
  }
});

test("numbered pagination stays left to right in a right-to-left table", () => {
  const markup = renderToStaticMarkup(
    createElement(
      "div",
      { dir: "rtl" },
      createElement(Pagination, {
        current: 2,
        total: 33,
        pageSize: 10,
        onChange: () => {},
      }),
    ),
  );
  assert.match(markup, /صفحهٔ ۲ از ۴/);
  assert.match(
    markup,
    /<div dir="ltr"[^>]*>.*aria-label="صفحهٔ قبلی".*aria-label="صفحهٔ ۱".*aria-label="صفحهٔ ۲" aria-current="page".*aria-label="صفحهٔ ۴".*aria-label="صفحهٔ بعدی"/,
  );
});

test("legacy local phone numbers recover the trunk zero as text", () => {
  assert.equal(normalizeIranianPhone("۹۱۲ ۳۴۵ ۶۷۸۹"), "09123456789");
  assert.equal(normalizeIranianPhone("(21) 1234-5678"), "02112345678");
  assert.equal(normalizeIranianPhone("09123456789"), "09123456789");
  assert.equal(normalizeIranianPhone("+۹۸ ۹۱۲ ۳۴۵ ۶۷۸۹"), "+98 912 345 6789");
  assert.equal(normalizeIranianPhone("12345678"), "12345678");

  const person = peopleReadDTO.parse({
    ID: 1,
    PhoneNumber: "9123456789",
    Legal: false,
    FirstName: null,
    LastName: null,
    PersonCode: null,
    NationalCode: null,
    EmailAddress: null,
    Profession: null,
    CompanyName: null,
    CompanyEconomicCode: null,
    CompanyRegistrationCode: null,
    Tbl_PeoplePosts: null,
  });
  assert.equal(person.PhoneNumber, "09123456789");

  const supplier = {
    People_CompaniesID: 1,
    ContactTel: "9123456789",
  };
  assert.equal(
    parseInput(supplierInputSchema, { ...supplier, SupplierCountry: "ایران" })
      .ContactTel,
    "09123456789",
  );
  assert.equal(
    parseInput(supplierInputSchema, { ...supplier, SupplierCountry: "فرانسه" })
      .ContactTel,
    "9123456789",
  );
});

test("Persian number display and input preserve numeric types and leading zeros in IDs", () => {
  assert.equal(toPersianDigits("ORD-0012"), "ORD-۰۰۱۲");
  assert.equal(normalizeNumericInput("−۱٬۲۳۴٫۵۶"), "-1234.56");
  assert.equal(normalizeNumericInput("٣٫١٤"), "3.14");
  assert.equal(normalizeNumericInput("۰"), "0");
  assert.equal(
    parseInput(sqlDecimal(9, 2), Number(normalizeNumericInput("۱۲٫۵۱"))),
    12.51,
  );
  assert.equal(parseInput(sqlInteger, Number(normalizeNumericInput("۲۴"))), 24);
  assert.throws(() => parseInput(sqlInteger, "۲۴"), InputValidationError);
  const person = parseInput(personInputSchema, {
    Legal: false,
    FirstName: "علی",
    LastName: "رضایی",
    NationalCode: "۰۰۱۲۳۴۵۶۷۸",
    PhoneNumber: "۰۹۱۲۳۴۵۶۷۸۹",
    PostID: 1,
  });
  assert.equal(person.NationalCode, "0012345678");
  assert.equal(person.PhoneNumber, "09123456789");
});

test("numeric form input only strips correctly grouped thousands separators", () => {
  for (const [input, normalized] of [
    [" ۱٬۲۳۴٬۵۶۷٫۸۹ ", "1234567.89"],
    ["1,234.50", "1234.50"],
    ["۱\u202f۲۳۴٫۵", "1234.5"],
    ["−٠٫٥", "-0.5"],
    [".5", ".5"],
    ["1.", "1."],
    ["1e3", "1e3"],
    ["", ""],
  ]) {
    assert.equal(normalizeNumericInput(input), normalized, input);
  }

  for (const input of [
    "۱۲,۵",
    "۱۲ ۳",
    "۱٬۲٬۳",
    "1,234٬567",
    "1\n234",
    "12٫3,456",
    "1.2.3",
    "12abc",
    "1e99999",
  ]) {
    assert.equal(normalizeNumericInput(input), null, input);
  }
});

test("the shared numeric control renders inside an Ant Design form field", () => {
  const markup = renderToStaticMarkup(
    createElement(
      Form,
      { initialValues: { AreaSqM: 12.5 } },
      createElement(
        FormItem,
        { name: "AreaSqM" },
        createElement(InputNumber, { min: 0, step: 0.01 }),
      ),
    ),
  );
  assert.match(markup, /role="spinbutton"[^>]*aria-valuenow="12\.5"/);
});

const contracts: {
  schema: z.ZodType;
  valid: Record<string, unknown>;
  field: string;
  limit: number;
}[] = [
  {
    schema: plantInputSchema,
    valid: { CommonName: "گل", ScientificName: "Rose", PlantFamily: "Rose" },
    field: "CommonName",
    limit: 150,
  },
  {
    schema: supplierInputSchema,
    valid: {
      People_CompaniesID: 1,
      CompanyName: "شرکت",
      ContactTel: "02112345678",
    },
    field: "CompanyName",
    limit: 150,
  },
  {
    schema: greenhouseInputSchema,
    valid: {
      GreenhouseName: "گلخانه",
      GreenhouseAddress: "تهران",
      OwnerPersonID: 1,
    },
    field: "GreenhouseName",
    limit: 150,
  },
  {
    schema: growthStageInputSchema,
    valid: { VarietyID: 1, StageOrder: 1, StageName: "رشد" },
    field: "StageName",
    limit: 100,
  },
  {
    schema: nurseryRoomInputSchema,
    valid: { NurseryRoomCode: "1", NurseryRoomName: "اتاق" },
    field: "NurseryRoomName",
    limit: 100,
  },
  {
    schema: warehouseInputSchema,
    valid: { WarehouseCode: "1", WarehouseName: "انبار" },
    field: "WarehouseName",
    limit: 150,
  },
  {
    schema: seedPackageInputSchema,
    valid: { CropVariety: 1, SerialNumber: "A1" },
    field: "SerialNumber",
    limit: 50,
  },
];
test("write boundaries accept existing column limits and reject overflow before persistence", () => {
  for (const { schema, valid, field, limit } of contracts) {
    assert.ok(schema.safeParse(valid).success, field);
    assert.ok(
      schema.safeParse({ ...valid, [field]: "a".repeat(limit) }).success,
      field,
    );
    const overflow = schema.safeParse({
      ...valid,
      [field]: "a".repeat(limit + 1),
    });
    assert.equal(overflow.success, false, field);
    if (!overflow.success)
      assert.ok(
        overflow.error.issues.some((issue) => issue.path[0] === field),
        field,
      );
  }
});

test("grafting rejects duplicate people, fractional counts and oversized tool descriptions", () => {
  const input = {
    OrderID: 1,
    ColdRoomExitDate: new Date(),
    GraftingDate: new Date(),
    TrayNumber: 1,
    TrayID: 5,
    TrayRevision: "current",
    CellPerTrayNumber: 1,
    CellHeight: 1,
    TrayMaterial: "A",
    PlantingBed: "B",
    GraftingClamp: "C",
    GraftingStick: "D",
    TechnicianPersonID: 1,
    Workers: [{ PersonID: 2 }],
  };
  const parsed = createGraftingOperationSchema.parse(input);
  for (const key of [
    "TrayNumber",
    "CellPerTrayNumber",
    "CellHeight",
    "TrayMaterial",
  ]) {
    assert.equal(key in parsed, false);
  }
  assert.equal(
    createGraftingOperationSchema.safeParse({
      ...input,
      Workers: [{ PersonID: 2 }, { PersonID: 2 }],
    }).success,
    false,
  );
  assert.equal(
    createGraftingOperationSchema.safeParse({
      ...input,
      TrayID: 1.5,
    }).success,
    false,
  );
  assert.equal(
    createGraftingOperationSchema.safeParse({
      ...input,
      GraftingStick: "a".repeat(51),
    }).success,
    false,
  );
});

test("the date picker and SQL DATE contract preserve the same day across time zones", () => {
  const value = new Date("2026-11-15T00:00:00.000Z");
  const pickerDate = toCalendarDate(value);
  assert.equal(pickerDate?.format("YYYY/MM/DD"), "۱۴۰۵/۰۸/۲۴");
  assert.equal(pickerDateToISO(pickerDate), "2026-11-15");
  assert.deepEqual(
    calendarDateSchema.parse(pickerDateToISO(pickerDate)),
    value,
  );
  assert.deepEqual(
    calendarDateSchema.parse("2026-11-15T00:00:00+03:30"),
    value,
  );
  assert.equal(formatPersianDate(value.toISOString()), "۱۴۰۵/۰۸/۲۴");
  assert.equal(pickerDateToISO(null), null);
  assert.equal(formatPersianDate(""), "—");
  assert.equal(calendarDateSchema.safeParse("2026-02-30").success, false);
});

test("write boundaries preserve numbers and identifiers and localize type errors", () => {
  const schema = z.object({
    WeightGram: sqlDecimal(8, 2),
    SeedCount: sqlInteger.nonnegative(),
    SerialNumber: z.string(),
  });
  const input = { WeightGram: 17.25, SeedCount: 0, SerialNumber: "0017" };
  assert.deepEqual(parseInput(schema, input), input);
  assert.equal(
    schema.safeParse({ ...input, WeightGram: 17.251 }).success,
    false,
  );
  assert.equal(
    schema.safeParse({ ...input, SeedCount: 2147483648 }).success,
    false,
  );
  assert.throws(
    () => parseInput(schema, { ...input, WeightGram: "17.25", SeedCount: 0.5 }),
    (error) => {
      assert.ok(error instanceof InputValidationError);
      assert.deepEqual(error.fieldErrors.WeightGram, ["عدد معتبر وارد کنید."]);
      assert.deepEqual(error.fieldErrors.SeedCount, ["عدد صحیح وارد کنید."]);
      return true;
    },
  );
});

test("warehouse timestamps and the dashboard clock use the Tehran calendar day", () => {
  const base = {
    SeedPackageID: 1,
    WarehouseID: 1,
    TransactionType: true,
    PackageQuantity: 1,
  };
  const beforeMidnight = new Date("2026-11-14T20:29:00.000Z");
  const midnight = new Date("2026-11-14T20:30:00.000Z");
  assert.equal(getTehranDay(beforeMidnight), "2026-11-14");
  assert.equal(getTehranDay(midnight), "2026-11-15");
  assert.equal(formatTehranTime(midnight.getTime()), "۰۰:۰۰");
  assert.equal(
    formatPersianDate(midnight, { kind: "timestamp" }),
    "۱۴۰۵/۰۸/۲۴",
  );
  assert.equal(
    pickerDateToISO(toCalendarDate(midnight, "timestamp")),
    "2026-11-15",
  );
  assert.deepEqual(
    seedWarehousingInputSchema.parse({ ...base, TransactionDate: "2026-11-15" })
      .TransactionDate,
    midnight,
  );
  assert.deepEqual(
    seedWarehousingInputSchema.parse({
      ...base,
      TransactionDate: beforeMidnight.toISOString(),
    }).TransactionDate,
    beforeMidnight,
  );
  assert.equal(
    seedWarehousingInputSchema.parse(base).TransactionDate,
    undefined,
  );
});
