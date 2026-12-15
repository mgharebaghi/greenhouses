import assert from "node:assert/strict";
import { test } from "node:test";
import type * as TrayActions from "../features/tray-types/actions";
import type { TrayTypeRecord } from "../features/tray-types/types/record";
import {
  normalizeTraySearch,
  parseTrayInteger,
  trayTypeSuggestions,
} from "../features/tray-types/domain/options";
import { trayTypeInputSchema } from "../features/tray-types/schema";
import { createServerLoader } from "./helpers/server-loader";

const route = "/dashboard/tray-types";

test("tray actions require a valid session before accessing records or producer options", async () => {
  const { load, invalidations } = createServerLoader({}, null);
  const actions = load("@/features/tray-types/actions") as typeof TrayActions;
  await assert.rejects(actions.getTrayTypes(), { name: "AuthenticationError" });
  await assert.rejects(actions.getTrayProducerOptions(), {
    name: "AuthenticationError",
  });
  for (const result of [
    await actions.createTrayType({}),
    await actions.updateTrayType({ id: 1, data: {} }),
    await actions.deleteTrayType(1),
  ]) {
    assert.equal(result.status, "error");
    assert.match(result.message, /نشست شما معتبر نیست/);
  }
  assert.deepEqual(invalidations, []);
});

test("tray writes store registry IDs, allow clearing fields, and ignore extra payload properties", async () => {
  const writes: unknown[] = [];
  const lookups: number[] = [];
  const tx = {
    tbl_People_Companies: {
      findUnique: async ({ where }: { where: { ID: number } }) => {
        lookups.push(where.ID);
        if (where.ID === 7) return { Legal: true };
        if (where.ID === 8) return { Legal: false };
        return null;
      },
    },
    tbl_TrayTypes: {
      create: async (args: unknown) => writes.push(args),
      update: async (args: unknown) => writes.push(args),
    },
  };
  const { load, invalidations } = createServerLoader({
    $transaction: async (work: (db: typeof tx) => Promise<unknown>) => work(tx),
  });
  const actions = load("@/features/tray-types/actions") as typeof TrayActions;

  const input = {
    TrayTypeName: "  سینی نمونه  ",
    TrayMaterial: "  ",
    TrayHoleNumber: 50,
    TrayHoleVolume: 0,
    ProducerID: 7,
    ID: 100,
    producerName: "untrusted",
  };
  assert.equal((await actions.createTrayType(input)).status, "ok");
  const data = {
    TrayTypeName: "سینی نمونه",
    TrayMaterial: null,
    TrayHoleNumber: 50,
    TrayHoleVolume: 0,
    ProducerID: 7,
  };
  assert.equal(
    (await actions.updateTrayType({ id: 3, data: { ...input, ProducerID: 8 } }))
      .status,
    "ok",
  );
  assert.equal(
    (
      await actions.updateTrayType({
        id: 3,
        data: { TrayMaterial: "", ProducerID: null },
      })
    ).status,
    "ok",
  );
  assert.deepEqual(lookups, [7, 8]);
  assert.deepEqual(writes, [
    { data },
    { where: { ID: 3 }, data: { ...data, ProducerID: 8 } },
    {
      where: { ID: 3 },
      data: {
        TrayTypeName: null,
        TrayMaterial: null,
        TrayHoleNumber: null,
        TrayHoleVolume: null,
        ProducerID: null,
      },
    },
  ]);
  assert.deepEqual(invalidations, [
    route,
    route,
    "/dashboard/seed-planting",
    "/dashboard/grafting",
    route,
    "/dashboard/seed-planting",
    "/dashboard/grafting",
  ]);

  for (const [field, value] of [
    ["TrayTypeName", "x".repeat(151)],
    ["TrayMaterial", "x".repeat(101)],
    ["TrayHoleNumber", 1.5],
    ["TrayHoleNumber", -1],
    ["TrayHoleNumber", "50"],
    ["TrayHoleVolume", 2147483648],
    ["TrayHoleVolume", Infinity],
    ["ProducerID", 999],
    ["ProducerID", 0],
  ] as const) {
    const result = await actions.createTrayType({ [field]: value });
    assert.equal(result.status, "error", field);
    if (result.status === "error") assert.ok(result.fieldErrors?.[field]);
  }
  assert.equal(writes.length, 3);
  assert.deepEqual(invalidations, [
    route,
    route,
    "/dashboard/seed-planting",
    "/dashboard/grafting",
    route,
    "/dashboard/seed-planting",
    "/dashboard/grafting",
  ]);
});

test("tray list shows natural and company names without exposing registry details", async () => {
  const fields = {
    TrayTypeName: null,
    TrayMaterial: null,
    TrayHoleNumber: null,
    TrayHoleVolume: null,
  };
  const { load } = createServerLoader({
    tbl_TrayTypes: {
      findMany: async (args: {
        select: { Tbl_People_Companies: { select: object } };
      }) => {
        assert.deepEqual(args.select.Tbl_People_Companies.select, {
          Legal: true,
          FirstName: true,
          LastName: true,
          CompanyName: true,
        });
        const natural = {
          Legal: false,
          FirstName: "علی",
          LastName: "نمونه",
          CompanyName: null,
        };
        const company = { ...natural, Legal: true, CompanyName: "شرکت نمونه" };
        return [
          { ...fields, ID: 3, ProducerID: 7, Tbl_People_Companies: company },
          { ...fields, ID: 2, ProducerID: 8, Tbl_People_Companies: natural },
          { ...fields, ID: 1, ProducerID: null, Tbl_People_Companies: null },
        ];
      },
    },
  });
  const { getTrayTypes } = load(
    "@/features/tray-types/actions",
  ) as typeof TrayActions;
  assert.deepEqual(await getTrayTypes(), [
    { ...fields, ID: 3, ProducerID: 7, producerName: "شرکت نمونه" },
    { ...fields, ID: 2, ProducerID: 8, producerName: "علی نمونه" },
    { ...fields, ID: 1, ProducerID: null, producerName: null },
  ]);
});

test("tray deletion keeps database protection and sanitizes foreign key failures", async () => {
  const deletions: number[] = [];
  const tx = {
    tbl_SeedPlanting: {
      findFirst: async ({ where }: { where: { TrayID: number } }) =>
        where.TrayID === 5 ? { ID: 1 } : null,
    },
    tbl_GraftingOperation: {
      findFirst: async ({ where }: { where: { TrayID: number } }) =>
        where.TrayID === 6 ? { ID: 2 } : null,
    },
    tbl_TrayTypes: {
      delete: async ({ where }: { where: { ID: number } }) => {
        deletions.push(where.ID);
        if (where.ID === 7)
          throw Object.assign(new Error("PRIVATE_CONSTRAINT"), {
            code: "P2003",
          });
      },
    },
  };
  const { load, invalidations } = createServerLoader({
    $transaction: async (work: (db: typeof tx) => Promise<unknown>) => work(tx),
  });
  const { deleteTrayType } = load(
    "@/features/tray-types/actions",
  ) as typeof TrayActions;
  assert.equal((await deleteTrayType(0)).status, "error");
  for (const id of [5, 6]) {
    const linked = await deleteTrayType(id);
    assert.equal(linked.status, "error");
    assert.match(linked.message, /قابل حذف نیست/);
  }
  assert.deepEqual(deletions, []);
  const blocked = await deleteTrayType(7);
  assert.equal(blocked.status, "error");
  assert.match(blocked.message, /قابل حذف نیست/);
  assert.doesNotMatch(blocked.message, /PRIVATE_CONSTRAINT/);
  assert.equal((await deleteTrayType(8)).status, "ok");
  assert.deepEqual(deletions, [7, 8]);
  assert.deepEqual(invalidations, [route]);
});

function trayRecord(fields: Partial<TrayTypeRecord>): TrayTypeRecord {
  return {
    ID: 1,
    TrayTypeName: null,
    TrayMaterial: null,
    TrayHoleNumber: null,
    TrayHoleVolume: null,
    ProducerID: null,
    producerName: null,
    ...fields,
  };
}

test("tray suggestions merge saved values with catalog cc presets, deduplicate and sort numbers", () => {
  const options = trayTypeSuggestions([
    trayRecord({
      TrayTypeName: " Custom ٥ ",
      TrayMaterial: "جنس سفارشی",
      TrayHoleNumber: 999,
      TrayHoleVolume: 82,
    }),
    trayRecord({
      TrayTypeName: "custom 5",
      TrayMaterial: "جنس سفارشی",
      TrayHoleNumber: 50,
      TrayHoleVolume: 9,
    }),
    trayRecord({ TrayHoleVolume: 82 }),
    trayRecord({ TrayHoleVolume: 50 }),
  ]);
  assert.equal(options.TrayTypeName.length, 8);
  assert.ok(options.TrayTypeName.some(({ value }) => value === "Custom ٥"));
  assert.equal(options.TrayMaterial.length, 7);
  const counts = options.TrayHoleNumber.map(({ value }) =>
    parseTrayInteger(value),
  );
  assert.deepEqual(counts, [...new Set(counts)]);
  assert.equal(counts.at(0), 12);
  assert.equal(counts.at(-1), 999);
  assert.deepEqual(
    options.TrayHoleVolume.map(({ value }) => parseTrayInteger(value)),
    [
      9, 10, 13, 17, 23, 25, 28, 30, 36, 50, 58, 65, 80, 82, 90, 118, 120, 181,
      370, 421,
    ],
  );
  assert.ok(
    trayTypeSuggestions([]).TrayHoleVolume.some(
      ({ value }) => parseTrayInteger(value) === 50,
    ),
  );
  assert.equal(normalizeTraySearch("سيني ۵۰"), normalizeTraySearch("سینی 50"));
});

test("custom integer values work in Persian and English without rounding or coupling fields", () => {
  for (const value of ["۱٬۲۳۴", "1234", "١٢٣٤"]) {
    assert.equal(parseTrayInteger(value), 1234);
  }
  assert.equal(parseTrayInteger(" "), null);
  assert.equal(parseTrayInteger("۰"), 0);
  for (const value of ["۱۲٫۵", "12.5", "12.0", "-2", "1e2", "12cc"]) {
    assert.ok(Number.isNaN(parseTrayInteger(value)), value);
  }

  const result = trayTypeInputSchema.safeParse({
    TrayTypeName: "مدل سفارشی",
    TrayMaterial: "جنس سفارشی",
    TrayHoleNumber: parseTrayInteger("۵۳"),
    TrayHoleVolume: parseTrayInteger("۹۱"),
  });
  assert.ok(result.success);
  assert.equal(result.data.TrayHoleNumber, 53);
  assert.equal(result.data.TrayHoleVolume, 91);
  assert.equal(
    trayTypeInputSchema.safeParse({
      TrayHoleNumber: parseTrayInteger("2147483648"),
    }).success,
    false,
  );
});
