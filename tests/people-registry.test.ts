import assert from "node:assert/strict";
import { test } from "node:test";
import { createServerLoader } from "./helpers/server-loader";

function assertNoLegacySelection(query: unknown) {
  if (!query || typeof query !== "object") return;
  for (const [key, value] of Object.entries(query)) {
    if (key === "LegacyLink" || key === "RegistryLink") {
      assert.equal(value, undefined, `legacy relation selected through ${key}`);
    } else {
      assertNoLegacySelection(value);
    }
  }
}

const registryPerson = {
  ID: 20,
  Legal: false,
  CompanyName: null,
  FirstName: "Registry",
  LastName: "Person",
  NationalCode: "۰۰۱۲۳۴۵۶۷۸",
};

test("all operational reads use only the unified registry, including public QR and seedling cycles", async () => {
  const order = {
    ID: 10,
    OrderCode: "TEST",
    OrderDate: new Date("2026-12-01"),
    OrderCount: 3,
    Tbl_People_Companies_Tbl_Orders_CustomerIDToTbl_People_Companies:
      registryPerson,
    Tbl_People_Companies_Tbl_Orders_ProjectManagerToTbl_People_Companies: null,
    _count: {
      Tbl_SeedPlanting: 0,
      Tbl_StartSeedlingCycle: 0,
      Tbl_GraftingOperation: 0,
      Tbl_OrderTrayRFID: 0,
    },
  };
  function rows(values: unknown[]) {
    return async (query: unknown) => {
      assertNoLegacySelection(query);
      return values;
    };
  }
  const { load } = createServerLoader({
    $queryRaw: async () =>
      assert.fail("reads must not probe for legacy tables"),
    tbl_Greenhouses: {
      findMany: rows([{ ID: 1, Tbl_People_Companies: registryPerson }]),
      count: async () => 1,
    },
    tbl_Orders: {
      findMany: rows([order]),
      findUnique: async (query: unknown) => {
        assertNoLegacySelection(query);
        return order;
      },
      groupBy: async () => [],
      count: async () => 0,
    },
    tbl_GraftingOperation: {
      findMany: rows([
        { ID: 3, Tbl_People_Companies: registryPerson, Tbl_GraftWorkers: [] },
      ]),
      count: async () => 0,
    },
    tbl_SeedPlanting: {
      groupBy: async () => [],
      findMany: rows([
        { ID: 4, Tbl_People_Companies: registryPerson, Tbl_Orders: null },
      ]),
      aggregate: async () => ({ _count: { _all: 0 }, _sum: {} }),
    },
    tbl_SeedPackage: { count: async () => 0 },
    tbl_StartSeedlingCycle: {
      count: async () => 0,
      findMany: rows([{ ID: 5, Tbl_Orders: order }]),
    },
    tbl_PeoplePosts: { findMany: rows([{ ID: 1, PostName: "پیوند زن" }]) },
    tbl_People_Companies: { findMany: rows([registryPerson]) },
  });

  const tasks = [
    ["@/features/greenhouses/actions", "getGreenhouses", [], /Registry/],
    ["@/features/orders/actions", "getAllOrders", [], /Registry/],
    [
      "@/features/orders/actions",
      "getProductionOrderOptions",
      [],
      /Registry Person/,
    ],
    ["@/features/orders/actions", "getOrderById", [10], /Registry/],
    [
      "@/features/orders/server/queries",
      "getPublicOrderById",
      [10],
      /Registry/,
    ],
    ["@/features/grafting/actions", "getAllGraftingOperations", [], /Registry/],
    ["@/features/seed-planting/actions", "getSeedPlantings", [], /Registry/],
    [
      "@/features/seedling-cycles/server/read",
      "getStartSeedlingCycles",
      [],
      /Registry Person/,
    ],
    [
      "@/features/dashboard/server/read",
      "getDashboardOverview",
      [{ start: "2026-12-01", end: "2026-12-02" }],
      /Registry Person/,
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

test("greenhouse create and edit save direct individual or company owner IDs, and reject missing owners", async () => {
  const writes: number[] = [];
  const save = async ({ data }: { data: { OwnerID: number } }) => {
    writes.push(data.OwnerID);
    return { ID: 4 };
  };
  const db = {
    tbl_Greenhouses: {
      findFirst: async () => null,
      create: save,
      update: save,
    },
    tbl_People_Companies: {
      findUnique: async (query: { where: { ID: number } }) => {
        assertNoLegacySelection(query);
        if (query.where.ID === 20) return registryPerson;
        if (query.where.ID === 21)
          return { ID: 21, Legal: true, CompanyName: "Company" };
        return null;
      },
    },
  };
  const { load } = createServerLoader({
    ...db,
    $queryRaw: async () => assert.fail("no legacy metadata query"),
    $transaction: async (run: (tx: typeof db) => unknown) => run(db),
  });
  const actions = load("@/features/greenhouses/actions");
  const create =
    actions.createGreenhouse as typeof import("@/features/greenhouses/actions").createGreenhouse;
  const update =
    actions.updateGreenhouse as typeof import("@/features/greenhouses/actions").updateGreenhouse;
  const greenhouse = { GreenhouseName: "GH", GreenhouseAddress: "Address" };
  for (const OwnerPersonID of [20, 21]) {
    const data = { ...greenhouse, OwnerPersonID };
    assert.equal((await create(data)).status, "ok");
    assert.equal((await update({ id: 4, data })).status, "ok");
  }
  const invalid = { ...greenhouse, OwnerPersonID: 999 };
  for (const failure of [
    await create(invalid),
    await update({ id: 4, data: invalid }),
  ]) {
    assert.equal(failure.status, "error");
    assert.ok("fieldErrors" in failure && failure.fieldErrors?.OwnerPersonID);
  }
  assert.deepEqual(writes, [20, 20, 21, 21]);
});
