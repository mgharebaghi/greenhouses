import assert from "node:assert/strict";
import { test } from "node:test";
import { createServerLoader } from "./helpers/server-loader";

function assertNoRegistrySelection(query: unknown) {
  if (!query || typeof query !== "object") return;
  for (const [key, value] of Object.entries(query)) {
    if (key === "LegacyLink" || key === "RegistryLink") {
      assert.equal(value, undefined, `missing table selected through ${key}`);
    } else {
      assertNoRegistrySelection(value);
    }
  }
}

const legacyPerson = {
  ID: 7,
  FirstName: "Legacy",
  LastName: "Person",
  NationalCode: "0012345678",
};
const registryPerson = {
  ID: 20,
  Legal: false,
  FirstName: "Registry",
  LastName: "Person",
  NationalCode: "۰۰۱۲۳۴۵۶۷۸",
};

test("pages, public order QR and person form options can read a database without the registry link table", async () => {
  const order = {
    ID: 10,
    OrderCode: "TEST",
    OrderDate: new Date("2026-12-01"),
    OrderCount: 3,
    Tbl_People_Tbl_Orders_CustomerIDToTbl_People: legacyPerson,
    Tbl_People_Tbl_Orders_ProjectManagerToTbl_People: null,
    _count: {
      Tbl_SeedPlanting: 0,
      Tbl_StartSeedlingCycle: 0,
      Tbl_GraftingOperation: 0,
    },
  };
  function rows(values: unknown[]) {
    return async (query: unknown) => {
      assertNoRegistrySelection(query);
      return values;
    };
  }
  const { load } = createServerLoader({
    $queryRaw: async (query: TemplateStringsArray) => {
      assert.match(query.join(""), /OBJECT_ID.*Tbl_PersonRegistryLink/);
      return [{ available: 0 }];
    },
    tbl_Greenhouses: {
      findMany: rows([{ ID: 1, Tbl_People: legacyPerson }]),
      count: async () => 1,
    },
    tbl_Orders: {
      findMany: rows([order]),
      findUnique: async (query: unknown) => {
        assertNoRegistrySelection(query);
        return order;
      },
      groupBy: async () => [],
      count: async () => 0,
    },
    tbl_GraftingOperation: {
      findMany: rows([
        { ID: 3, Tbl_People: legacyPerson, Tbl_GraftWorkers: [] },
      ]),
      count: async () => 0,
    },
    tbl_SeedPlanting: {
      groupBy: async () => [],
      findMany: rows([{ ID: 4, Tbl_People: legacyPerson, Tbl_Orders: null }]),
      aggregate: async () => ({ _count: { _all: 0 }, _sum: {} }),
    },
    tbl_SeedPackage: { count: async () => 0 },
    tbl_StartSeedlingCycle: { count: async () => 0 },
    tbl_PeoplePosts: { findMany: rows([{ ID: 1, PostName: "پیوند زن" }]) },
    tbl_People_Companies: { findMany: rows([registryPerson]) },
    tbl_People: { findMany: rows([legacyPerson]) },
  });

  const tasks = [
    ["@/features/greenhouses/actions", "getGreenhouses", [], /Legacy/],
    ["@/features/orders/actions", "getAllOrders", [], /Legacy/],
    [
      "@/features/orders/actions",
      "getProductionOrderOptions",
      [],
      /Legacy Person/,
    ],
    ["@/features/orders/actions", "getOrderById", [10], /Legacy/],
    ["@/features/orders/server/queries", "getPublicOrderById", [10], /Legacy/],
    ["@/features/grafting/actions", "getAllGraftingOperations", [], /Legacy/],
    ["@/features/seed-planting/actions", "getSeedPlantings", [], /Legacy/],
    [
      "@/features/dashboard/server/read",
      "getDashboardOverview",
      [{ start: "2026-12-01", end: "2026-12-02" }],
      /Legacy Person/,
    ],
    [
      "@/features/people/actions",
      "getGreenhouseOwnerOptions",
      [],
      /Registry Person/,
    ],
    [
      "@/features/people/actions",
      "getOrderPersonOptions",
      [],
      /Registry Person/,
    ],
    [
      "@/features/grafting/actions",
      "getGraftingFormData",
      [],
      /Registry Person/,
    ],
    [
      "@/features/seed-planting/actions",
      "getTechnicians",
      [],
      /Registry Person/,
    ],
  ] as const;

  for (const [module, name, args, expected] of tasks) {
    const action = load(module)[name] as (
      ...args: unknown[]
    ) => Promise<unknown>;
    assert.match(JSON.stringify(await action(...args)), expected, name);
  }
});

test("without the link table a natural owner can save and a company gets a field error without an unsafe reference", async () => {
  const writes: number[] = [];
  const db = {
    tbl_Greenhouses: {
      findFirst: async () => null,
      create: async ({ data }: { data: { OwnerID: number } }) => {
        writes.push(data.OwnerID);
        return { ID: 4 };
      },
      update: async ({ data }: { data: { OwnerID: number } }) => {
        writes.push(data.OwnerID);
        return { ID: 4 };
      },
    },
    tbl_People_Companies: {
      findUnique: async (query: { where: { ID: number } }) => {
        assertNoRegistrySelection(query);
        return query.where.ID === 20
          ? registryPerson
          : { ID: 21, Legal: true, CompanyName: "Company" };
      },
      findMany: async () => [],
    },
    tbl_People: {
      findMany: async (query: unknown) => {
        assertNoRegistrySelection(query);
        return [legacyPerson];
      },
    },
    personRegistryLink: {
      create: async () => assert.fail("missing table was written"),
    },
  };
  const { load } = createServerLoader({
    ...db,
    $queryRaw: async () => [{ available: 0 }],
    $transaction: async (run: (tx: typeof db) => unknown) => run(db),
  });
  const create = load("@/features/greenhouses/actions").createGreenhouse as (
    input: unknown,
  ) => Promise<{ status: string; fieldErrors?: { OwnerPersonID?: string[] } }>;
  const greenhouse = { GreenhouseName: "GH", GreenhouseAddress: "Address" };
  const update = load("@/features/greenhouses/actions")
    .updateGreenhouse as (params: {
    id: number;
    data: unknown;
  }) => ReturnType<typeof create>;
  assert.equal(
    (await create({ ...greenhouse, OwnerPersonID: 20 })).status,
    "ok",
  );
  const unavailable = await create({ ...greenhouse, OwnerPersonID: 21 });
  assert.equal(unavailable.status, "error");
  assert.match(
    unavailable.fieldErrors?.OwnerPersonID?.[0] ?? "",
    /جدول ارتباط اشخاص/,
  );
  assert.equal(
    (await update({ id: 4, data: { ...greenhouse, OwnerPersonID: 20 } }))
      .status,
    "ok",
  );
  assert.ok(
    (await update({ id: 4, data: { ...greenhouse, OwnerPersonID: 21 } }))
      .fieldErrors?.OwnerPersonID,
  );
  assert.deepEqual(writes, [7, 7]);
});
