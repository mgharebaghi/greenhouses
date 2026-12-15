import assert from "node:assert/strict";
import { test } from "node:test";
import bcrypt from "bcryptjs";
import fs from "node:fs";
import ts from "typescript";
import type { GraftingListResponse } from "../features/grafting/types";
import type { SeedPlantingDetails } from "../features/seed-planting/types/details";
import { productionTrayRevision } from "../features/tray-types/domain/production-choice";
import { createServerLoader } from "./helpers/server-loader";

type Result = {
  status: string;
  message?: string;
  fieldErrors?: Record<string, string[]>;
  dta?: { PersonCode: string }[];
};
type Action = (...args: unknown[]) => Promise<Result>;

test("disabling an account blocks new logins and rejects its existing session", async () => {
  const credentials = { username: "admin", password: "test-password" };
  const user = {
    ID: 1,
    Username: credentials.username,
    PasswordHash: bcrypt.hashSync(credentials.password, 4),
    IsActive: true as boolean | null,
  };
  type StoredSession = {
    PublicID: string;
    SecretHash: string;
    ExpiresAt: Date;
    UserId: number;
  };
  let session: StoredSession | undefined;
  let token: string | undefined;
  let sessionWrites = 0;
  const { load } = createServerLoader(
    {
      users: { findUnique: async () => user },
      session: {
        create: async ({ data }: { data: StoredSession }) => {
          session = data;
          sessionWrites++;
        },
        findFirst: async () => session,
      },
    },
    undefined,
    {
      cookies: () => ({
        get: () => ({ value: token }),
        set: ({ value }: { value: string }) => {
          token = value;
        },
      }),
    },
  );
  const { signIn } = load("@/server/auth/actions") as { signIn: Action };
  const { ReadSession } = load("@/server/auth/session") as {
    ReadSession: () => Promise<unknown>;
  };

  assert.equal((await signIn(credentials)).status, "ok");
  assert.ok(token);
  assert.deepEqual(await ReadSession(), {
    status: "ok",
    code: 200,
    id: user.ID,
    username: user.Username,
  });

  for (const inactive of [false, null]) {
    user.IsActive = inactive;
    assert.equal((await signIn(credentials)).status, "error");
    assert.deepEqual(await ReadSession(), { status: "error", code: 403 });
  }
  assert.equal(sessionWrites, 1);
});

test("an unreachable session database keeps the login page available and blocks protected access", async () => {
  const sessionError = new Error(
    "Can't reach database server at test endpoint",
  );
  sessionError.name = "PrismaClientInitializationError";
  const loginError = Object.assign(new Error("Database connection failed"), {
    errorCode: "P1001",
  });
  const loader = createServerLoader(
    {
      users: {
        findUnique: async () => {
          throw loginError;
        },
      },
    },
    sessionError,
  );
  const auth = loader.load("@/server/auth/actions");
  const requireAuth = auth.requireAuth as (
    route: string,
  ) => Promise<string | undefined>;

  const notice = await requireAuth("/");
  assert.match(notice ?? "", /ارتباط با پایگاه داده برقرار نشد/);
  assert.equal(await requireAuth("/dashboard"), notice);
  const login = auth.signIn as Action;
  const result = await login({ username: "admin", password: "password" });
  assert.equal(result.status, "error");
  assert.equal(result.message, notice);
});

test("known Prisma connection and pool failures during auth return a safe dashboard message", async () => {
  for (const code of ["P1001", "P1002", "P1017", "P2024"]) {
    let queries = 0;
    const { load } = createServerLoader(
      {
        session: {
          findFirst: async () => {
            queries++;
            throw Object.assign(new Error("PRIVATE_SQL_ENDPOINT"), { code });
          },
        },
      },
      undefined,
      {
        cookies: () => ({ get: () => ({ value: "csn_test.secret" }) }),
      },
    );
    const requireAuth = load("@/server/auth/actions").requireAuth as (
      route: string,
    ) => Promise<string | undefined>;
    const notice = await requireAuth("/dashboard");
    assert.match(notice ?? "", /ارتباط با پایگاه داده برقرار نشد/);
    assert.doesNotMatch(notice ?? "", /PRIVATE_SQL_ENDPOINT/);
    assert.equal(queries, 1);
  }
});

test("plant variety mutations revalidate the dashboard page after saving", async () => {
  const loader = createServerLoader({
    tbl_PlantVariety: {
      create: async () => undefined,
      update: async () => undefined,
      delete: async () => undefined,
    },
  });
  const { createPlantVariety, updatePlantVariety, deletePlantVariety } =
    loader.load("@/features/plant-varieties/actions") as Record<string, Action>;
  const variety = { VarietyName: "واریته نمونه" };

  assert.equal((await createPlantVariety(variety)).status, "ok");
  assert.equal(
    (await updatePlantVariety({ id: 1, data: variety })).status,
    "ok",
  );
  assert.equal((await deletePlantVariety(1)).status, "ok");
  assert.deepEqual(loader.invalidations, [
    "/dashboard/plantvarities",
    "/dashboard/plantvarities",
    "/dashboard/plantvarities",
  ]);
});

test("warehouse managers are selected by numeric ID and validated as natural people", async () => {
  const writes: Record<string, unknown>[] = [];
  const lookups: unknown[] = [];
  const loader = createServerLoader({
    tbl_People_Companies: {
      findFirst: async ({
        where,
      }: {
        where: { ID: number; Legal: boolean };
      }) => {
        lookups.push(where);
        return where.ID === 7 && where.Legal === false
          ? { FirstName: "علی", LastName: "نمونه" }
          : null;
      },
    },
    tbl_Warehouses: {
      create: async ({ data }: { data: Record<string, unknown> }) =>
        writes.push(data),
      update: async ({ data }: { data: Record<string, unknown> }) =>
        writes.push(data),
    },
  });
  const create = loader.load("@/features/warehouses/server/create")
    .createWarehouse as Action;
  const update = loader.load("@/features/warehouses/server/update")
    .updateWarehouse as Action;
  const base = { WarehouseCode: "001", WarehouseName: "انبار نمونه" };
  assert.ok(
    (await create({ ...base, WarehouseManagerID: "7" })).fieldErrors
      ?.WarehouseManagerID,
  );
  assert.ok(
    (await create({ ...base, WarehouseManagerID: 8 })).fieldErrors
      ?.WarehouseManagerID,
  );
  assert.equal(writes.length, 0);
  assert.equal(
    (
      await create({
        ...base,
        WarehouseManagerID: 7,
        WarehouseManagerName: "نام جعلی",
      })
    ).status,
    "ok",
  );
  assert.deepEqual(writes[0], { ...base, WarehouseManagerName: "علی نمونه" });
  assert.equal(
    (await update(1, { ...base, WarehouseManagerID: null })).status,
    "ok",
  );
  assert.equal(writes[1].WarehouseManagerName, null);
  assert.equal((await update(1, base)).status, "ok");
  assert.equal(writes[2].WarehouseManagerName, undefined);
  assert.equal(
    (await update(1, { ...base, WarehouseManagerID: 7 })).status,
    "ok",
  );
  assert.equal(writes[3].WarehouseManagerName, "علی نمونه");
  assert.deepEqual(lookups, [
    { ID: 8, Legal: false },
    { ID: 7, Legal: false },
    { ID: 7, Legal: false },
  ]);
});

test("seed package expiration is previewed and saved by the server in the production calendar", async () => {
  const writes: {
    ExpirationDate?: Date | null;
    ProductionDate?: Date | null;
    SupplierID?: number | null;
  }[] = [];
  const seedPackages = {
    create: async ({ data }: { data: (typeof writes)[number] }) => {
      writes.push(data);
      return { ID: 12 };
    },
    findUniqueOrThrow: async () => ({
      ProductionDate: new Date("2024-02-29"),
      ExpirationDate: new Date("2025-02-28"),
    }),
    update: async ({ data }: { data: (typeof writes)[number] }) =>
      writes.push(data),
  };
  const loader = createServerLoader({
    tbl_SeedPackage: seedPackages,
    $transaction: async (operation: (tx: unknown) => Promise<unknown>) =>
      operation({ tbl_SeedPackage: seedPackages }),
  });
  const create = loader.load("@/features/seed-packages/server/create")
    .createSeedPackage as Action;
  const update = loader.load("@/features/seed-packages/server/update")
    .updateSeedPackage as Action;
  const preview = loader.load("@/features/seed-packages/server/read")
    .getSeedPackageExpiration as (input: unknown) => Promise<string>;
  const base = { CropVariety: 1, SerialNumber: "001", SupplierID: 14 };
  const gregorian = {
    ...base,
    ProductionDate: "2024-02-29",
    ProductionCalendar: "gregorian",
    ExpirationDate: "2000-01-01",
  };
  const persian = {
    ...base,
    ProductionDate: "2025-03-20",
    ProductionCalendar: "persian",
  };

  assert.equal(await preview(gregorian), "2025-02-28");
  assert.equal((await create(gregorian)).status, "ok");
  assert.equal(writes[0].SupplierID, 14);
  assert.equal(
    writes[0].ExpirationDate?.toISOString(),
    "2025-02-28T00:00:00.000Z",
  );
  assert.equal(
    (await update(12, { ...gregorian, ProductionCalendar: "persian" })).status,
    "ok",
  );
  assert.equal(writes[1].ExpirationDate, undefined);
  assert.equal(await preview(persian), "2026-03-20");
  assert.equal((await update(12, { ...persian, SupplierID: 16 })).status, "ok");
  assert.equal(writes[2].SupplierID, 16);
  assert.equal(
    writes[2].ExpirationDate?.toISOString(),
    "2026-03-20T00:00:00.000Z",
  );
  assert.equal(
    (await update(12, { ...base, ProductionDate: null })).status,
    "ok",
  );
  assert.equal(writes[3].ExpirationDate, null);
});

test("seed package list recovers when the first database connection closes", async () => {
  let reads = 0;
  const connectionClosed = Object.assign(
    new Error("Server has closed the connection."),
    { code: "P1017" },
  );
  const loader = createServerLoader({
    tbl_SeedPackage: {
      findMany: async () => {
        if (++reads === 1) throw connectionClosed;
        return [
          {
            ID: 12,
            SerialNumber: "SEED-12",
            Tbl_suppliers: null,
            Tbl_plantVariety: null,
            WeightGram: "0",
          },
        ];
      },
    },
  });
  const getList = loader.load("@/features/seed-packages/actions")
    .getAllSeedPackages as () => Promise<unknown[]>;
  assert.deepEqual(await getList(), [
    {
      ID: 12,
      SerialNumber: "SEED-12",
      supplier: null,
      variety: null,
      WeightGram: 0,
    },
  ]);
  assert.equal(reads, 2);
});

test("seed package list keeps its public error and caps connection retries", async () => {
  for (const [code, expectedReads] of [
    ["P1017", 2],
    ["P2024", 1],
    ["P2021", 1],
  ] as const) {
    let reads = 0;
    const loader = createServerLoader({
      tbl_SeedPackage: {
        findMany: async () => {
          reads++;
          throw Object.assign(new Error("PRIVATE_DATABASE_ERROR"), { code });
        },
      },
    });
    const getList = loader.load("@/features/seed-packages/actions")
      .getAllSeedPackages as () => Promise<unknown[]>;
    await assert.rejects(getList(), {
      message:
        code === "P2021"
          ? "دریافت اطلاعات انجام نشد. لطفاً دوباره تلاش کنید."
          : "ارتباط با پایگاه داده برقرار نشد. لطفاً کمی بعد دوباره تلاش کنید.",
    });
    assert.equal(reads, expectedReads);
  }
});

test("every private feature action blocks anonymous access before touching Prisma", async () => {
  let accesses = 0;
  const database = new Proxy(
    {},
    {
      get() {
        accesses++;
        throw new Error("Unexpected database access");
      },
    },
  );
  const loader = createServerLoader(database, null);
  let checked = 0;
  for (const feature of fs.readdirSync("features")) {
    for (const operation of ["create", "read", "update", "delete"]) {
      const file = `features/${feature}/server/${operation}.ts`;
      if (!fs.existsSync(file)) continue;
      const ast = ts.createSourceFile(
        file,
        fs.readFileSync(file, "utf8"),
        ts.ScriptTarget.Latest,
        true,
      );
      const exports = loader.load(`@/${file.slice(0, -3)}`);
      for (const node of ast.statements) {
        if (
          !ts.isFunctionDeclaration(node) ||
          !node.modifiers?.some(
            (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
          )
        )
          continue;
        const action = exports[node.name!.text] as Action;
        let result: Result;
        try {
          result = await action(undefined, undefined);
        } catch (error) {
          assert.match(
            error instanceof Error ? error.message : String(error),
            /نشست/,
          );
          checked++;
          continue;
        }
        assert.equal(result.status, "error");
        assert.match(result.message ?? "", /نشست/);
        checked++;
      }
    }
  }
  assert.ok(checked >= 50);
  assert.equal(accesses, 0);
});
test("anonymous login rejects malformed input before database access", async () => {
  let reads = 0;
  const loader = createServerLoader(
    {
      users: {
        findUnique: () => {
          reads++;
        },
      },
    },
    null,
  );
  const login = loader.load("@/server/auth/actions").signIn as Action;
  assert.equal((await login(null)).status, "error");
  assert.equal(
    (await login({ username: "", password: "", remember: "true" })).status,
    "error",
  );
  assert.equal(reads, 0);
});
const personInput = {
  Legal: false,
  FirstName: "محمد",
  LastName: "محمدی",
  PersonCode: "999",
  NationalCode: "1234567890",
  PhoneNumber: "09123456789",
  EmailAddress: "a@b.co",
  Profession: "کارگر",
  PostID: 1,
};

test("unauthenticated mutations never reach persistence", async () => {
  let writes = 0;
  const loader = createServerLoader(
    {
      tbl_Plants: {
        create: () => {
          writes++;
        },
      },
    },
    null,
  );
  const action = loader.load("@/features/plants/server/create")
    .createPlant as Action;
  assert.equal(
    (
      await action({
        CommonName: "گل",
        ScientificName: "Rose",
        PlantFamily: "Rose",
      })
    ).status,
    "error",
  );
  assert.equal(writes, 0);
});

test("invalid input and overposting are handled before master-data writes", async () => {
  const writes: unknown[] = [];
  const loader = createServerLoader({
    tbl_Plants: {
      create: async (args: { data: unknown }) => writes.push(args.data),
    },
  });
  const action = loader.load("@/features/plants/server/create")
    .createPlant as Action;
  assert.equal((await action({ CommonName: "" })).status, "error");
  assert.equal(writes.length, 0);
  assert.equal(
    (
      await action({
        CommonName: "گل",
        ScientificName: "Rose",
        PlantFamily: "Rose",
        ID: 99,
        relation: {},
      })
    ).status,
    "ok",
  );
  assert.deepEqual(writes[0], {
    CommonName: "گل",
    ScientificName: "Rose",
    PlantFamily: "Rose",
  });
  assert.deepEqual(loader.invalidations, ["/dashboard/plants"]);
});

test("database errors become friendly failures instead of truthy success or raw SQL errors", async () => {
  for (const code of ["P2003", "P2025", "P2002"]) {
    const loader = createServerLoader({
      tbl_Plants: {
        delete: async () => {
          throw { code, message: "private SQL details" };
        },
      },
    });
    const action = loader.load("@/features/plants/server/delete")
      .deletePlant as Action;
    const result = await action(1);
    assert.equal(result.status, "error");
    assert.equal(result.message?.includes("SQL"), false);
  }
});

test("person code is generated inside a serializable transaction and retries serialization conflicts", async () => {
  let attempts = 0;
  const tx = {
    tbl_People_Companies: {
      findFirst: async () => ({ PersonCode: "7" }),
      create: async ({ data }: { data: typeof personInput }) => ({
        ID: 8,
        ...data,
        Tbl_PeoplePosts: { ID: 1, PostName: "کارگر" },
      }),
    },
  };
  const loader = createServerLoader({
    $transaction: async (
      operation: (tx: unknown) => Promise<unknown>,
      options: { isolationLevel: string },
    ) => {
      assert.equal(options.isolationLevel, "Serializable");
      if (++attempts === 1) throw { code: "P2034" };
      return operation(tx);
    },
  });
  const create = loader.load("@/features/people/server/create")
    .createPerson as Action;
  const result = await create(personInput);
  assert.equal(result.status, "ok");
  assert.equal(result.dta?.[0].PersonCode, "8");
  assert.equal(attempts, 2);
});

test("company writes force the legal role and preserve an unchanged historical identifier", async () => {
  const company = {
    ...personInput,
    Legal: true,
    CompanyName: "شرکت نمونه",
    CompanyEconomicCode: "0012",
    CompanyRegistrationCode: "0013",
  };
  const writes: { where?: unknown; data: Record<string, unknown> }[] = [];
  const record = {
    ID: 20,
    PersonCode: "8",
    NationalCode: "123456789",
    Tbl_PeoplePosts: { ID: 13, PostName: "شخصیت حقوقی" },
  };
  const companies = {
    findFirst: async () => ({ PersonCode: "7" }),
    create: async (args: { data: Record<string, unknown> }) => {
      writes.push(args);
      return { ...record, ...args.data };
    },
    update: async (args: (typeof writes)[number]) => {
      writes.push(args);
      return { ...args.data, ...record };
    },
  };
  const loader = createServerLoader({
    tbl_People_Companies: companies,
    $transaction: async (operation: (tx: unknown) => Promise<unknown>) =>
      operation({ tbl_People_Companies: companies }),
  });
  const create = loader.load("@/features/people/server/create")
    .createPerson as Action;
  const update = loader.load("@/features/people/server/update")
    .updatePerson as Action;

  const invalid = await create({ ...company, NationalCode: "012345678901" });
  assert.ok(invalid.fieldErrors?.NationalCode);
  assert.equal(writes.length, 0);

  const created = await create({ ...company, NationalCode: "۰۱۲۳۴۵۶۷۸" });
  assert.equal(created.status, "ok");
  assert.equal(writes[0].data.PostID, 13);
  assert.equal(writes[0].data.FirstName, null);
  assert.equal(writes[0].data.LastName, null);
  assert.equal(writes[0].data.NationalCode, "012345678");
  assert.equal(writes[0].data.CompanyRegistrationCode, "0013");

  const edited = await update({
    id: 20,
    data: { ...company, NationalCode: undefined },
  });
  assert.equal(edited.status, "ok");
  assert.deepEqual(writes[1].where, { ID: 20, Legal: true });
  assert.equal(writes[1].data.NationalCode, undefined);
});

test("supplier writes use the linked person's type and preserve text identifiers", async () => {
  const writes: Record<string, unknown>[] = [];
  const tx = {
    tbl_People_Companies: {
      findUnique: async ({ where }: { where: { ID: number } }) =>
        where.ID === 31
          ? { Legal: false }
          : where.ID === 32
            ? { Legal: true }
            : null,
    },
    tbl_Suppliers: {
      create: async ({ data }: { data: Record<string, unknown> }) =>
        writes.push(data),
      update: async ({ data }: { data: Record<string, unknown> }) =>
        writes.push(data),
    },
  };
  const loader = createServerLoader({
    $transaction: async (operation: (tx: unknown) => Promise<unknown>) =>
      operation(tx),
  });
  const create = loader.load("@/features/suppliers/server/create")
    .createSupplier as Action;
  const update = loader.load("@/features/suppliers/server/update")
    .updateSupplier as Action;
  const input = {
    People_CompaniesID: 31,
    FirstName: "علی",
    LastName: "نمونه",
    BrandName: "بذر",
    ContactTel: "02100000000",
    LicenseNumber: "0012",
  };

  const wrongTypes = await create({
    ...input,
    People_CompaniesID: "31",
    ContactTel: 123,
  });
  assert.ok(wrongTypes.fieldErrors?.People_CompaniesID);
  assert.ok(wrongTypes.fieldErrors?.ContactTel);
  const missingPerson = await create({ ...input, People_CompaniesID: 99 });
  assert.ok(missingPerson.fieldErrors?.People_CompaniesID);
  const mismatchedType = await create({ ...input, PersonKind: "legal" });
  assert.ok(mismatchedType.fieldErrors?.People_CompaniesID);
  assert.equal(writes.length, 0);

  assert.equal(
    (await create({ ...input, Legal: true, PersonKind: "natural" })).status,
    "ok",
  );
  assert.equal(writes[0].People_CompaniesID, 31);
  assert.equal(writes[0].FirstName, null);
  assert.equal(writes[0].LastName, null);
  assert.equal(writes[0].BrandName, "بذر");
  assert.equal(writes[0].ContactTel, "02100000000");
  assert.equal(writes[0].LicenseNumber, "0012");
  assert.equal("Legal" in writes[0], false);
  assert.equal("PersonKind" in writes[0], false);

  const legalInput = {
    ...input,
    People_CompaniesID: 32,
    PersonKind: "legal",
    FirstName: "  مهسا  ",
    LastName: "  مدیر  ",
  };
  assert.ok(
    (await create({ ...legalInput, FirstName: "آ".repeat(151) })).fieldErrors
      ?.FirstName,
  );
  assert.equal(writes.length, 1);
  assert.equal((await create(legalInput)).status, "ok");
  assert.equal(writes[1].FirstName, "مهسا");
  assert.equal(writes[1].LastName, "مدیر");
  const mismatchedUpdate = await update({
    id: 1,
    data: { ...legalInput, People_CompaniesID: 31 },
  });
  assert.ok(mismatchedUpdate.fieldErrors?.People_CompaniesID);
  assert.equal(writes.length, 2);

  assert.equal(
    (
      await update({
        id: 1,
        data: { ...legalInput, FirstName: "سارا", LastName: " " },
      })
    ).status,
    "ok",
  );
  assert.equal(writes[2].FirstName, "سارا");
  assert.equal(writes[2].LastName, null);
  assert.equal(
    (await update({ id: 1, data: { ...input, PersonKind: "natural" } })).status,
    "ok",
  );
  assert.equal(writes[3].FirstName, null);
  assert.equal(writes[3].LastName, null);
});

test("unavailable recovery storage blocks reads and all writes without touching Prisma", async () => {
  let accesses = 0;
  const loader = createServerLoader(
    new Proxy(
      {},
      {
        get() {
          accesses++;
          throw new Error("Unexpected database access");
        },
      },
    ),
  );
  const input = {
    GraftingOperationID: 1,
    WorkersLoss: [{ ID: 99, LossPerWorker: 1 }],
  };
  for (const [operation, name, args] of [
    ["create", "createRecoveryRoom", [input]],
    ["update", "updateRecoveryRoom", [1, input]],
    ["delete", "deleteRecoveryRoom", [1]],
  ] as const) {
    const result = await (
      loader.load(`@/features/recovery-rooms/server/${operation}`)[
        name
      ] as Action
    )(...args);
    assert.equal(result.status, "error");
    assert.match(result.message ?? "", /بخش ریکاوری در حال حاضر در دسترس نیست/);
  }
  const reads = loader.load("@/features/recovery-rooms/server/read");
  for (const name of [
    "getAllRecoveryRooms",
    "getGraftingOperationsForDropdown",
  ])
    await assert.rejects(
      (reads[name] as () => Promise<unknown>)(),
      /بخش ریکاوری در حال حاضر در دسترس نیست/,
    );
  assert.equal(accesses, 0);
});

const catalogTray = {
  ID: 52,
  TrayTypeName: "Custom",
  TrayHoleNumber: 19,
  TrayHoleVolume: 5,
  TrayMaterial: "PP",
  ProducerID: null,
};
const alternateTray = { ...catalogTray, ID: 53, TrayHoleNumber: 10 };
const trayChoice = {
  TrayID: catalogTray.ID,
  TrayRevision: productionTrayRevision(catalogTray),
};
const trayModel = {
  findUnique: async ({ where }: { where: { ID: number } }) =>
    [catalogTray, alternateTray].find((tray) => tray.ID === where.ID) ?? null,
};

const graftingInput = {
  ...trayChoice,
  OrderID: 1,
  ColdRoomExitDate: new Date("2026-10-01"),
  GraftingDate: new Date("2026-10-02"),
  TrayNumber: 1,
  CellPerTrayNumber: 999,
  CellHeight: 999,
  TrayMaterial: "forged",
  PlantingBed: "",
  GraftingClamp: "",
  GraftingStick: "",
};

test("grafting form lists all natural technicians and only workers with the grafting post", async () => {
  const loader = createServerLoader({
    tbl_Orders: {
      findMany: async () => [
        { ID: 1, OrderCode: "O000001", OrderCount: 400, OrderDate: null },
      ],
    },
    tbl_SeedPlanting: {
      groupBy: async () => [{ OrderID: 1, _sum: { SeedPlantingNumber: 73 } }],
    },
    tbl_PeoplePosts: {
      findMany: async () => [
        { ID: 1, PostName: "پيونـد‌زن" },
        { ID: 2, PostName: "مدیر پروژه" },
      ],
    },
    tbl_People_Companies: {
      findMany: async ({ where }: { where: { PostID?: unknown } }) => {
        assert.deepEqual(where, {
          Legal: false,
          ...(where.PostID ? { PostID: { in: [1] } } : {}),
        });
        return [
          {
            ID: 24,
            Legal: false,
            FirstName: "New",
            LastName: "Grafting",
            NationalCode: "۰۰۱۲۳۴۵۶۷۸",
          },
          {
            ID: 25,
            Legal: false,
            FirstName: "Other",
            LastName: "Grafting",
            NationalCode: "0012345679",
          },
          ...(where.PostID
            ? []
            : [
                { ID: 26, Legal: false, FirstName: "Worker", LastName: "Only" },
              ]),
        ];
      },
    },
  });
  const getFormData = loader.load("@/features/grafting/actions")
    .getGraftingFormData as () => Promise<{
    orders: { OrderCount: number; plantedSeedCount: number | null }[];
    workers: { id: number }[];
    technicians: { id: number; label: string }[];
  }>;
  const data = await getFormData();
  assert.equal(data.orders[0].OrderCount, 400);
  assert.equal(data.orders[0].plantedSeedCount, 73);
  assert.deepEqual(
    data.workers.map(({ id }) => id),
    [24, 25],
  );
  assert.deepEqual(
    data.technicians.map(({ id }) => id),
    [24, 25, 26],
  );
  assert.match(data.technicians[0].label, /New Grafting/);
});

test("grafting saves direct technician and worker IDs and preserves existing assignments", async () => {
  let workers: unknown;
  let technicianId: number | undefined;
  let trays: number | undefined;
  let plantedCount: number | null = 73;
  const snapshots: { TrayID: number }[] = [];
  const tx = {
    tbl_TrayTypes: trayModel,
    tbl_SeedPlanting: {
      groupBy: async (query: unknown) => {
        assert.deepEqual(query, {
          by: ["OrderID"],
          where: { OrderID: 1, SeedPlantingNumber: { gt: 0 } },
          _sum: { SeedPlantingNumber: true },
        });
        return plantedCount == null
          ? []
          : [{ OrderID: 1, _sum: { SeedPlantingNumber: plantedCount } }];
      },
    },
    tbl_People_Companies: {
      findUnique: async ({ where }: { where: { ID: number } }) => {
        if (where.ID === 33)
          return {
            Legal: false,
            Tbl_PeoplePosts: { PostName: "پيونـد‌زن" },
          };
        assert.equal(where.ID, 22);
        return {
          Legal: false,
          NationalCode: "۰۰۱۲۳۴۵۶۷۸",
          Tbl_PeoplePosts: { PostName: "مدیر پروژه" },
        };
      },
      findMany: async () => [],
    },
    tbl_GraftingOperation: {
      findUniqueOrThrow: async () => ({
        OrderID: graftingInput.OrderID,
        TrayID: catalogTray.ID,
        GraftingTechnicianID: 2,
      }),
      create: async ({
        data,
      }: {
        data: {
          GraftingTechnicianID: number;
          TrayNumber: number;
        } & (typeof snapshots)[number];
      }) => {
        technicianId = data.GraftingTechnicianID;
        trays = data.TrayNumber;
        snapshots.push(data);
        return { ID: 7 };
      },
      update: async ({
        data,
      }: {
        data: {
          GraftingTechnicianID: number;
          TrayNumber: number;
        } & (typeof snapshots)[number];
      }) => {
        technicianId = data.GraftingTechnicianID;
        trays = data.TrayNumber;
        snapshots.push(data);
      },
    },
    tbl_GraftWorkers: {
      findMany: async () => [{ ID: 8, GraftWorkerID: 9 }],
      createMany: async ({ data }: { data: unknown }) => {
        workers = data;
      },
    },
  };
  const loader = createServerLoader({
    $transaction: async (operation: (tx: unknown) => Promise<unknown>) =>
      operation(tx),
  });
  const create = loader.load("@/features/grafting/server/create")
    .createGraftingOperation as Action;
  const update = loader.load("@/features/grafting/server/update")
    .updateGraftingOperation as Action;
  const result = await create({
    ...graftingInput,
    TechnicianPersonID: 22,
    Workers: [{ PersonID: 33, LossPerWorker: 99 }],
  });
  assert.equal(result.status, "ok");
  assert.equal(technicianId, 22);
  assert.equal(trays, 4);
  assert.equal(snapshots[0].TrayID, catalogTray.ID);
  for (const removed of ["CellPerTrayNumber", "CellHeight", "TrayMaterial"]) {
    assert.equal(Object.hasOwn(snapshots[0], removed), false);
  }
  assert.deepEqual(workers, [{ GraftingOperationID: 7, GraftWorkerID: 33 }]);
  plantedCount = 50;
  technicianId = undefined;
  workers = undefined;
  assert.equal(
    (
      await update(7, {
        ...graftingInput,
        TrayID: alternateTray.ID,
        TrayRevision: productionTrayRevision(alternateTray),
        TechnicianPersonID: 22,
        CellPerTrayNumber: 13,
        Workers: [{ PersonID: 9 }, { PersonID: 33 }],
      })
    ).status,
    "ok",
  );
  assert.equal(technicianId, 22);
  assert.equal(trays, 5);
  assert.equal(snapshots[1].TrayID, alternateTray.ID);
  assert.deepEqual(workers, [{ GraftingOperationID: 7, GraftWorkerID: 33 }]);
  assert.ok(
    (
      await update(7, {
        ...graftingInput,
        TrayRevision: "stale",
      })
    ).fieldErrors?.TrayID,
  );
  plantedCount = null;
  assert.ok((await update(7, graftingInput)).fieldErrors?.OrderID);
});

test("grafting writes reject legal, unknown-type, and missing technicians but accept a natural person directly", async () => {
  let technician: { Legal: boolean | null } | null = { Legal: true };
  const writes: unknown[] = [];
  const tx = {
    tbl_TrayTypes: trayModel,
    tbl_SeedPlanting: {
      groupBy: async () => [{ OrderID: 1, _sum: { SeedPlantingNumber: 30 } }],
    },
    tbl_People_Companies: {
      findUnique: async () => technician,
    },
    tbl_GraftingOperation: {
      create: async ({ data }: { data: { GraftingTechnicianID: number } }) => {
        writes.push(data.GraftingTechnicianID);
        return { ID: 7 };
      },
    },
  };
  const loader = createServerLoader({
    $transaction: async (
      operation: (tx: unknown) => Promise<unknown>,
      options: unknown,
    ) => {
      assert.deepEqual(options, { isolationLevel: "Serializable" });
      return operation(tx);
    },
  });
  const create = loader.load("@/features/grafting/server/create")
    .createGraftingOperation as Action;
  const input = { ...graftingInput, TechnicianPersonID: 12 };
  assert.ok((await create(input)).fieldErrors?.TechnicianPersonID);
  technician = { Legal: null };
  assert.ok((await create(input)).fieldErrors?.TechnicianPersonID);
  technician = null;
  assert.ok((await create(input)).fieldErrors?.TechnicianPersonID);
  assert.deepEqual(writes, []);
  technician = { Legal: false };
  assert.equal((await create(input)).status, "ok");
  assert.deepEqual(writes, [12]);
});

test("grafting rejects an out-of-role new worker at save time in both create and edit", async () => {
  let writes = 0;
  const tx = {
    tbl_People_Companies: {
      findUnique: async () => ({
        Legal: false,
        Tbl_PeoplePosts: { PostName: "مدیر پروژه" },
      }),
    },
    tbl_GraftingOperation: {
      findUniqueOrThrow: async () => ({
        OrderID: graftingInput.OrderID,
        GraftingTechnicianID: 17,
      }),
      create: async () => {
        writes++;
      },
      update: async () => {
        writes++;
      },
    },
    tbl_GraftWorkers: {
      findMany: async () => [],
      createMany: async () => {
        writes++;
      },
    },
  };
  const { load } = createServerLoader({
    $transaction: async (operation: (tx: unknown) => Promise<unknown>) =>
      operation(tx),
  });
  const actions = load("@/features/grafting/actions");
  const create = actions.createGraftingOperation as Action;
  const update = actions.updateGraftingOperation as Action;
  const input = {
    ...graftingInput,
    TechnicianPersonID: 22,
    Workers: [{ PersonID: 26 }],
  };
  assert.ok((await create(input)).fieldErrors?.["Workers.0.PersonID"]);
  assert.ok((await update(7, input)).fieldErrors?.["Workers.0.PersonID"]);
  assert.ok(
    (await update(7, { ...input, Workers: [{ PersonID: -26 }] })).fieldErrors?.[
      "Workers.0.PersonID"
    ],
  );
  assert.equal(writes, 0);
});

test("grafting edits preserve existing technician and worker assignments when omitted", async () => {
  const saved = {
    OrderID: graftingInput.OrderID,
    GraftingTechnicianID: 16,
    TrayID: catalogTray.ID,
  };
  let written: unknown;
  const loader = createServerLoader({
    $transaction: async (operation: (tx: unknown) => Promise<unknown>) =>
      operation({
        tbl_TrayTypes: trayModel,
        tbl_SeedPlanting: {
          groupBy: async () => [
            { OrderID: 1, _sum: { SeedPlantingNumber: 30 } },
          ],
        },
        tbl_GraftingOperation: {
          findUniqueOrThrow: async () => saved,
          update: async ({ data }: { data: unknown }) => {
            written = data;
          },
        },
        tbl_GraftWorkers: {
          findMany: async () => [{ GraftWorkerID: 99 }],
          deleteMany: async () =>
            assert.fail("omitted workers must not be removed"),
          createMany: async () =>
            assert.fail("omitted workers must not be recreated"),
        },
      }),
  });
  const update = loader.load("@/features/grafting/server/update")
    .updateGraftingOperation as Action;
  assert.equal((await update(7, graftingInput)).status, "ok");
  assert.equal(
    (written as { GraftingTechnicianID?: number }).GraftingTechnicianID,
    undefined,
  );
});

test("warehouse updates persist zero quantity and false transaction type", async () => {
  let written: Record<string, unknown> = {};
  const loader = createServerLoader({
    tbl_WarehousesTransaction: {
      update: async ({ data }: { data: Record<string, unknown> }) => {
        written = data;
        return { ID: 1, ...data };
      },
    },
  });
  const update = loader.load("@/features/seed-warehousing/server/update")
    .updateSeedWarehousing as Action;
  assert.equal(
    (
      await update(1, {
        SeedPackageID: 1,
        WarehouseID: 2,
        TransactionType: false,
        PackageQuantity: 0,
      })
    ).status,
    "ok",
  );
  assert.equal(written.PackageQuantity, 0);
  assert.equal(written.TransactionType, false);
});

test("warehouse create uses server time for an empty date and update keeps the saved timestamp", async () => {
  const writes: { TransactionDate?: Date }[] = [];
  const loader = createServerLoader({
    tbl_WarehousesTransaction: {
      create: async ({ data }: { data: (typeof writes)[number] }) =>
        writes.push(data),
      update: async ({ data }: { data: (typeof writes)[number] }) =>
        writes.push(data),
    },
  });
  const create = loader.load("@/features/seed-warehousing/server/create")
    .createSeedWarehousing as Action;
  const update = loader.load("@/features/seed-warehousing/server/update")
    .updateSeedWarehousing as Action;
  const input = {
    SeedPackageID: 1,
    WarehouseID: 2,
    TransactionType: false,
    PackageQuantity: 1,
  };
  const before = Date.now();
  assert.equal(
    (await create({ ...input, TransactionDate: null })).status,
    "ok",
  );
  const timestamp = writes[0]?.TransactionDate?.getTime();
  assert.ok(
    timestamp !== undefined && timestamp >= before && timestamp <= Date.now(),
  );
  assert.equal((await update(1, input)).status, "ok");
  assert.equal(writes[1]?.TransactionDate, undefined);
  assert.equal(
    (await update(1, { ...input, TransactionDate: "2026-11-15" })).status,
    "ok",
  );
  assert.equal(
    writes[2]?.TransactionDate?.toISOString(),
    "2026-11-14T20:30:00.000Z",
  );
});

test("private queries require a session; public QR queries keep working without one", async () => {
  let reads = 0;
  const loader = createServerLoader(
    {
      tbl_Orders: {
        findUnique: async () => {
          reads++;
          return null;
        },
      },
    },
    null,
  );
  const privateRead = loader.load("@/features/orders/server/read")
    .getOrderById as (id: number) => Promise<unknown>;
  await assert.rejects(privateRead(1));
  assert.equal(reads, 0);
  const publicRead = loader.load("@/features/orders/server/queries")
    .getPublicOrderById as (id: number) => Promise<unknown>;
  assert.equal(await publicRead(1), null);
  assert.equal(reads, 1);
});

test("read actions report a public message when persistence fails", async () => {
  const loader = createServerLoader({
    tbl_Plants: {
      findMany: async () => {
        throw new Error("DB_INTERNAL_DETAIL");
      },
    },
  });
  const readPlants = loader.load("@/features/plants/server/read")
    .getPlants as Action;
  await assert.rejects(() => readPlants(), {
    message: "دریافت اطلاعات انجام نشد. لطفاً دوباره تلاش کنید.",
  });
});

test("production read contracts keep displayed relations and exclude unrelated contact data", async () => {
  const person = {
    ID: 14,
    FirstName: "Test",
    LastName: "Person",
    PersonCode: "000014",
    NationalCode: "1111111111",
    Legal: false,
    CompanyName: null,
    PhoneNumber: "mock-phone",
    EmailAddress: "mock-email",
  };
  type Selection = { [key: string]: true | { select: Selection } };
  function project(
    row: Record<string, unknown>,
    selection: Selection,
  ): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(selection).map(([key, field]) => {
        const value = row[key];
        if (field === true || value == null) return [key, value];
        if (Array.isArray(value))
          return [key, value.map((item) => project(item, field.select))];
        return [key, project(value as Record<string, unknown>, field.select)];
      }),
    );
  }
  const loader = createServerLoader({
    tbl_GraftingOperation: {
      findMany: async ({ select }: { select: Selection }) => [
        project(
          {
            ID: 1,
            TrayID: null,
            TrayNumber: 123,
            Tbl_TrayTypes: null,
            Tbl_Orders: {
              ID: 2,
              OrderCode: "O-2",
              QRCode: new Uint8Array([1]),
            },
            Tbl_People_Companies: person,
            Tbl_GraftWorkers: [
              { ID: 3, GraftWorkerID: 14, Tbl_People_Companies: person },
            ],
          },
          select,
        ),
      ],
    },
    tbl_SeedPlanting: {
      findMany: async ({ select }: { select: Selection }) => [
        project(
          {
            ID: 4,
            TrayID: catalogTray.ID,
            TrayNumber: 321,
            Tbl_TrayTypes: { ...catalogTray, Tbl_People_Companies: person },
            SeedType: false,
            PlantingDate: new Date("2026-07-01"),
            Tbl_People_Companies: person,
            Tbl_Greenhouses: { GreenhouseName: "GH" },
            Tbl_Orders: {
              OrderCode: "O-2",
              Tbl_SeedPackage_Tbl_Orders_RootstockIDToTbl_SeedPackage: {
                SerialNumber: "SN-5",
                Tbl_plantVariety: {
                  VarietyName: "V",
                  Tbl_Plants: { CommonName: "Plant" },
                },
              },
              Tbl_SeedPackage_Tbl_Orders_ScionIDToTbl_SeedPackage: null,
            },
          },
          select,
        ),
      ],
    },
  });
  const getGrafting = loader.load("@/features/grafting/actions")
    .getAllGraftingOperations as () => Promise<GraftingListResponse>;
  const getPlanting = loader.load("@/features/seed-planting/actions")
    .getSeedPlantings as () => Promise<SeedPlantingDetails[]>;
  const grafting = (await getGrafting()).data?.[0];
  const planting = (await getPlanting())[0];
  assert.equal(grafting?.order?.OrderCode, "O-2");
  assert.equal(grafting?.TrayID, null);
  assert.equal(grafting?.tray, null);
  assert.equal(grafting?.TrayNumber, 123);
  assert.equal(planting.TrayID, catalogTray.ID);
  assert.equal(planting.TrayNumber, 321);
  assert.deepEqual(planting.tray, {
    ...catalogTray,
    producerName: "Test Person",
  });
  assert.deepEqual(grafting?.workers[0].person, {
    ID: 14,
    FirstName: "Test",
    LastName: "Person",
    PersonCode: "000014",
    NationalCode: "1111111111",
  });
  assert.deepEqual(planting.technician, {
    FirstName: "Test",
    LastName: "Person",
  });
  assert.equal(planting.PlantingDate, "2026-07-01T00:00:00.000Z");
  assert.equal(planting.SeedType, false);
  assert.equal(
    planting.order?.rootstockPackage?.variety?.plant?.CommonName,
    "Plant",
  );
  assert.equal(planting.order?.rootstockPackage?.SerialNumber, "SN-5");
  assert.equal(planting.order?.scionPackage, null);
  assert.doesNotMatch(
    JSON.stringify({ grafting, planting }),
    /Tbl_|QRCode|PhoneNumber|EmailAddress/,
  );
  assert.doesNotMatch(JSON.stringify(planting), /NationalCode/);
});

test("production order options use the direct company name and expose only selection data", async () => {
  const loader = createServerLoader({
    tbl_Orders: {
      findMany: async ({ select }: { select: Record<string, unknown> }) => {
        assert.doesNotMatch(
          JSON.stringify(select),
          /NationalCode|PhoneNumber|Email|ProjectManager|Tbl_suppliers/,
        );
        return [
          {
            ID: 12,
            OrderCode: "TEST",
            OrderDate: new Date("2026-12-01"),
            OrderCount: 0,
            Tbl_People_Companies_Tbl_Orders_CustomerIDToTbl_People_Companies: {
              Legal: true,
              CompanyName: " شرکت نمونه ",
              FirstName: "Contact",
              LastName: "Person",
            },
            Tbl_SeedPackage_Tbl_Orders_RootstockIDToTbl_SeedPackage: {
              Tbl_plantVariety: {
                VarietyName: "Variety",
                Tbl_Plants: { CommonName: "Plant" },
              },
            },
            Tbl_SeedPackage_Tbl_Orders_ScionIDToTbl_SeedPackage: null,
          },
        ];
      },
    },
  });
  const getOptions = loader.load("@/features/orders/actions")
    .getProductionOrderOptions as () => Promise<unknown[]>;
  assert.deepEqual(await getOptions(), [
    {
      ID: 12,
      OrderCode: "TEST",
      OrderCount: 0,
      OrderDate: "2026-12-01T00:00:00.000Z",
      customerName: "شرکت نمونه",
      rootstockVariety: {
        VarietyName: "Variety",
        plant: { CommonName: "Plant" },
      },
      scionVariety: null,
    },
  ]);
});

test("public order reads without a session, with a narrower projection than private details", async () => {
  const personKey =
    "Tbl_People_Companies_Tbl_Orders_CustomerIDToTbl_People_Companies";
  const selectedNames: string[][] = [];
  const database = {
    tbl_Orders: {
      findUnique: async ({
        select,
      }: {
        select: Record<string, { select: Record<string, boolean> }>;
      }) => {
        const names = Object.keys(select[personKey].select);
        selectedNames.push(names);
        return {
          ID: 2,
          OrderCode: "O-2",
          [personKey]: Object.fromEntries(
            names.map((key) => [
              key,
              key === "Legal"
                ? true
                : key === "CompanyName"
                  ? " Company "
                  : "value",
            ]),
          ),
        };
      },
    },
  };
  const anonymous = createServerLoader(database, null);
  const authenticated = createServerLoader(database);
  const publicRead = anonymous.load("@/features/orders/server/queries")
    .getPublicOrderById as (id: number) => Promise<object | null>;
  const privateRead = authenticated.load("@/features/orders/actions")
    .getOrderById as (id: number) => Promise<object | null>;
  const publicOrder = await publicRead(2);
  const privateOrder = await privateRead(2);
  assert.deepEqual(selectedNames, [
    ["Legal", "CompanyName", "FirstName", "LastName"],
    ["Legal", "CompanyName", "FirstName", "LastName", "NationalCode"],
  ]);
  assert.deepEqual(publicOrder && Reflect.get(publicOrder, "customer"), {
    FirstName: "Company",
    LastName: "",
  });
  assert.doesNotMatch(
    JSON.stringify(publicOrder),
    /NationalCode|Tbl_|Legal|CompanyName|PhoneNumber|EmailAddress/,
  );
  assert.match(JSON.stringify(privateOrder), /NationalCode/);
});

test("order and greenhouse person options include companies where the role permits them", async () => {
  const registry = [
    {
      ID: 51,
      Legal: false,
      FirstName: "Natural",
      LastName: "Person",
      PersonCode: "1",
      NationalCode: "0012345678",
    },
    {
      ID: 52,
      Legal: true,
      CompanyName: "Company",
      PersonCode: "2",
      NationalCode: "12345678901",
    },
  ];
  const loader = createServerLoader({
    tbl_People_Companies: {
      findMany: async ({ where }: { where: unknown }) => {
        assert.deepEqual(where, { Legal: { not: null } });
        return registry;
      },
    },
  });
  const people = loader.load("@/features/people/actions");
  const orderOptions = await (
    people.getOrderPersonOptions as () => Promise<{
      customers: { id: number }[];
      managers: { id: number }[];
    }>
  )();
  const owners = await (
    people.getGreenhouseOwnerOptions as () => Promise<{ id: number }[]>
  )();
  assert.deepEqual(
    orderOptions.customers.map(({ id }) => id),
    [51, 52],
  );
  assert.deepEqual(
    orderOptions.managers.map(({ id }) => id),
    [51],
  );
  assert.deepEqual(owners, [
    {
      id: 51,
      label: "Natural Person",
      legal: false,
      nationalCode: "0012345678",
    },
    {
      id: 52,
      label: "Company",
      legal: true,
      nationalCode: "12345678901",
    },
  ]);
});

test("orders write direct IDs, keep SupplierID separate, and reject legal managers", async () => {
  const company = {
    Legal: true,
    CompanyName: "Company",
    NationalCode: "12345678901",
    PersonCode: "2",
    PostID: 13,
    LegacyLink: null,
  };
  const writes: unknown[] = [];
  let lastNumber: number | null = 1;
  const readNumber = async (sql: TemplateStringsArray) => {
    const query = sql.join("");
    assert.ok(query.includes("FROM [dbo].[Tbl_Orders]"));
    assert.ok(query.includes("UPDLOCK, HOLDLOCK"));
    assert.ok(!/INSERT|UPDATE |DELETE/.test(query));
    return [{ lastNumber }];
  };
  const tx = {
    $queryRaw: readNumber,
    tbl_People_Companies: {
      findUnique: async ({ where }: { where: { ID: number } }) =>
        where.ID === 52 ? company : { Legal: false },
    },
    tbl_Orders: {
      create: async ({ data }: { data: { OrderCode: string } }) => {
        const code = Number(data.OrderCode.slice(2));
        assert.equal(code, (lastNumber ?? 0) + 1);
        lastNumber = code;
        writes.push(data);
        return { ID: 2, OrderCode: data.OrderCode };
      },
      update: async ({ data }: { data: unknown }) => {
        writes.push(data);
        return { ID: 2 };
      },
    },
  };
  const loader = createServerLoader({
    $queryRaw: readNumber,
    $transaction: async (
      operation: (tx: unknown) => Promise<unknown>,
      options: unknown,
    ) => {
      assert.deepEqual(options, { isolationLevel: "Serializable" });
      return operation(tx);
    },
  });
  const actions = loader.load("@/features/orders/actions");
  const create = actions.createOrder as Action;
  const update = actions.updateOrder as Action;
  const previewAction = actions.previewOrderCode as () => Promise<
    { status: "ok"; code: string } | { status: "error" }
  >;
  const preview = async () => {
    const result = await previewAction();
    return result.status === "ok" ? result.code : null;
  };
  lastNumber = null;
  assert.equal(await preview(), "O-0001");
  lastNumber = 1;
  assert.equal(await preview(), "O-0002");
  assert.equal(await preview(), "O-0002");
  assert.equal(writes.length, 0);
  const input = {
    OrderCode: "O-2",
    CustomerPersonID: 52,
    ManagerPersonID: 51,
    SupplierID: 36,
    OrderCount: 5,
  };
  assert.ok(
    (await create({ ...input, CustomerPersonID: 51, ManagerPersonID: 52 }))
      .fieldErrors?.ManagerPersonID,
  );
  assert.deepEqual(writes, []);
  assert.equal((await create(input)).status, "ok");
  assert.equal((writes[0] as { CustomerID: number }).CustomerID, 52);
  assert.equal((writes[0] as { ProjectManager: number }).ProjectManager, 51);
  assert.equal((writes[0] as { SupplierID: number }).SupplierID, 36);
  assert.equal((writes[0] as { OrderCode: string }).OrderCode, "O-0002");
  assert.equal(await preview(), "O-0003");
  lastNumber = 9999; // An order committed while the form was open.
  assert.equal((await create({ ...input, OrderCode: "forged" })).status, "ok");
  assert.equal((writes[1] as { OrderCode: string }).OrderCode, "O-10000");
  assert.equal(await preview(), "O-10001");
  lastNumber = 99_999_998;
  assert.equal(await preview(), "O-99999999");
  lastNumber = 99_999_999;
  assert.equal(await preview(), null);
  assert.equal(writes.length, 2);
  assert.equal((await update(2, { ...input, SupplierID: 36 })).status, "ok");
  const edited = writes[2] as {
    CustomerID: number;
    ProjectManager: number;
    SupplierID: number;
  };
  assert.equal(edited.CustomerID, 52);
  assert.equal(edited.ProjectManager, 51);
  assert.equal(edited.SupplierID, 36);
  assert.equal(Object.hasOwn(edited, "OrderCode"), false);
  assert.ok(
    (await update(2, { ...input, ManagerPersonID: 52 })).fieldErrors
      ?.ManagerPersonID,
  );
  assert.equal(writes.length, 3);
});

test("order create and edit reject missing or malformed required fields before writes", async () => {
  let transactions = 0;
  const loader = createServerLoader({
    $transaction: async () => {
      transactions++;
      assert.fail("Invalid orders must not start a transaction");
    },
  });
  const actions = loader.load("@/features/orders/actions");
  const create = actions.createOrder as Action;
  const update = actions.updateOrder as Action;
  const input = {
    OrderCode: "O-2",
    CustomerPersonID: 51,
    ManagerPersonID: 52,
    SupplierID: 53,
    OrderCount: 5,
  };
  for (const [field, values] of [
    ["OrderCount", [undefined, null, 0, 1.5, 2147483648, "5"]],
    ["CustomerPersonID", [null, 0]],
    ["ManagerPersonID", [null, 0]],
    ["SupplierID", [undefined, null, 0]],
  ] as const) {
    for (const value of values) {
      const invalid = { ...input, [field]: value };
      assert.ok((await create(invalid)).fieldErrors?.[field]);
      assert.ok((await update(1, invalid)).fieldErrors?.[field]);
    }
  }
  for (const field of ["CustomerPersonID", "ManagerPersonID"]) {
    assert.ok(
      (await create({ ...input, [field]: undefined })).fieldErrors?.[field],
    );
  }
  assert.equal(transactions, 0);
});

test("order edit retains existing customer and manager references when omitted, but requires missing references", async () => {
  let saved: { CustomerID: number | null; ProjectManager: number | null } = {
    CustomerID: 30,
    ProjectManager: 31,
  };
  const writes: Record<string, unknown>[] = [];
  const tx = {
    tbl_Orders: {
      findUniqueOrThrow: async ({ where }: { where: { ID: number } }) => {
        assert.equal(where.ID, 7);
        return saved;
      },
      update: async ({ data }: { data: Record<string, unknown> }) =>
        writes.push(data),
    },
  };
  const { load } = createServerLoader({
    $transaction: async (
      operation: (tx: unknown) => Promise<unknown>,
      options: unknown,
    ) => {
      assert.deepEqual(options, { isolationLevel: "Serializable" });
      return operation(tx);
    },
  });
  const update = load("@/features/orders/actions").updateOrder as Action;
  const input = { OrderCode: "  O-7  ", OrderCount: 1, SupplierID: 5 };
  assert.equal((await update(7, input)).status, "ok");
  assert.equal(Object.hasOwn(writes[0], "OrderCode"), false);
  assert.equal(writes[0].CustomerID, undefined);
  assert.equal(writes[0].ProjectManager, undefined);

  saved = { CustomerID: null, ProjectManager: null };
  const invalid = await update(7, input);
  assert.ok(invalid.fieldErrors?.CustomerPersonID);
  assert.ok(invalid.fieldErrors?.ManagerPersonID);
  assert.equal(writes.length, 1);
});

test("seed planting create and edit assign a natural technician by registry ID", async () => {
  const writes: {
    TechnicianID: number;
    TrayNumber: number;
    TrayID: number;
  }[] = [];
  let tray:
    | (Omit<typeof catalogTray, "TrayHoleNumber"> & {
        TrayHoleNumber: number | null;
      })
    | null = catalogTray;
  const save = async ({ data }: { data: (typeof writes)[number] }) =>
    writes.push(data);
  const tx = {
    tbl_TrayTypes: { findUnique: async () => tray },
    tbl_People_Companies: {
      findUnique: async ({ where }: { where: { ID: number } }) =>
        where.ID === 44 ? { Legal: true } : { Legal: false },
    },
    tbl_SeedPlanting: {
      findUniqueOrThrow: async () => ({ OrderID: 1, TrayID: null }),
      create: save,
      update: save,
    },
  };
  const loader = createServerLoader({
    $transaction: async (operation: (tx: unknown) => Promise<unknown>) =>
      operation(tx),
  });
  const planting = loader.load("@/features/seed-planting/actions");
  const create = planting.createSeedPlanting as Action;
  const update = planting.updateSeedPlanting as Action;
  const input = {
    OrderID: 1,
    SeedType: false,
    SeedPlantingNumber: 151,
    ...trayChoice,
    TrayNumber: 999,
    CellPerTrayNumber: 1,
    CellHeight: 2,
    TrayMaterial: "forged",
  };
  assert.ok(
    (await create({ ...input, TechnicianPersonID: 44 })).fieldErrors
      ?.TechnicianPersonID,
  );
  assert.equal(
    (await create({ ...input, TechnicianPersonID: 41 })).status,
    "ok",
  );
  assert.equal(
    (await update(1, { ...input, TechnicianPersonID: 42 })).status,
    "ok",
  );
  assert.ok(
    (await update(1, { ...input, TechnicianPersonID: 44 })).fieldErrors
      ?.TechnicianPersonID,
  );
  assert.ok(
    (await create({ ...input, TrayID: undefined })).fieldErrors?.TrayID,
  );
  assert.ok((await update(1, { ...input, TrayID: null })).fieldErrors?.TrayID);
  tray = alternateTray;
  assert.equal(
    (
      await update(1, {
        ...input,
        TechnicianPersonID: 42,
        TrayID: alternateTray.ID,
        TrayRevision: productionTrayRevision(alternateTray),
      })
    ).status,
    "ok",
  );
  tray = catalogTray;
  assert.equal(
    (
      await update(1, {
        ...input,
        TechnicianPersonID: 42,
        SeedPlantingNumber: 0,
      })
    ).status,
    "ok",
  );
  assert.deepEqual(
    writes.map(({ TechnicianID, TrayNumber }) => [TechnicianID, TrayNumber]),
    [
      [41, 8],
      [42, 8],
      [42, 16],
      [42, 0],
    ],
  );
  assert.deepEqual(
    writes.map(({ TrayID }) => TrayID),
    [52, 52, 53, 52],
  );
  for (const removed of ["CellPerTrayNumber", "CellHeight", "TrayMaterial"]) {
    assert.equal(Object.hasOwn(writes[0], removed), false);
  }
  for (const TrayHoleNumber of [0, -1, null, 2_147_483_648]) {
    const invalid = { ...catalogTray, TrayHoleNumber };
    tray = invalid;
    assert.ok(
      (
        await create({
          ...input,
          TrayRevision: productionTrayRevision(invalid),
        })
      ).fieldErrors?.TrayID,
    );
  }
  assert.ok((await create({ ...input, TrayID: -1 })).fieldErrors?.TrayID);
  tray = { ...catalogTray, TrayHoleVolume: 99 };
  assert.ok((await create(input)).fieldErrors?.TrayID);
  tray = null;
  assert.ok((await create(input)).fieldErrors?.TrayID);
  assert.equal(writes.length, 4);
});

test("production edits reject a different order before any write and leave the saved order out of the update", async () => {
  let savedOrderId: number | null = 1;
  const writes: Record<string, unknown>[] = [];
  const model = {
    findUniqueOrThrow: async ({ where }: { where: { ID: number } }) => {
      assert.equal(where.ID, 7);
      return {
        OrderID: savedOrderId,
        GraftingTechnicianID: 4,
        TrayID: catalogTray.ID,
      };
    },
    update: async ({ data }: { data: Record<string, unknown> }) =>
      writes.push(data),
  };
  const tx = {
    tbl_TrayTypes: trayModel,
    tbl_SeedPlanting: {
      ...model,
      groupBy: async () => [{ OrderID: 1, _sum: { SeedPlantingNumber: 73 } }],
    },
    tbl_StartSeedlingCycle: model,
    tbl_GraftingOperation: model,
    tbl_GraftWorkers: { findMany: async () => [] },
  };
  const { load } = createServerLoader({
    $transaction: async (
      operation: (tx: unknown) => Promise<unknown>,
      options: unknown,
    ) => {
      assert.deepEqual(options, { isolationLevel: "Serializable" });
      return operation(tx);
    },
  });
  const cases = [
    [
      "seed-planting",
      "updateSeedPlanting",
      {
        SeedType: false,
        SeedPlantingNumber: 40,
        TrayNumber: 999,
        ...trayChoice,
      },
    ],
    [
      "seedling-cycles",
      "updateStartSeedlingCycle",
      {
        SeedType: false,
        GerminationRoomExitDate: "2026-10-02",
        GreenhouseEntryDate: "2026-10-02",
        GreenhouseID: 2,
      },
    ],
    ["grafting", "updateGraftingOperation", graftingInput],
  ] as const;
  for (const [feature, action, input] of cases) {
    const update = load(`@/features/${feature}/actions`)[action] as Action;
    const count = writes.length;
    savedOrderId = 1;
    assert.ok((await update(7, { ...input, OrderID: 2 })).fieldErrors?.OrderID);
    savedOrderId = null;
    assert.ok((await update(7, { ...input, OrderID: 1 })).fieldErrors?.OrderID);
    assert.equal(writes.length, count);
    savedOrderId = 1;
    assert.equal((await update(7, { ...input, OrderID: 1 })).status, "ok");
    assert.equal(writes.length, count + 1);
    assert.equal(Object.hasOwn(writes[count], "OrderID"), false);
  }
});

test("warehouse recorder comes from a natural registry person and omission preserves historical text", async () => {
  const writes: { RecordedBy?: string | null }[] = [];
  const loader = createServerLoader({
    tbl_People_Companies: {
      findFirst: async ({
        where,
      }: {
        where: { ID: number; Legal: boolean };
      }) => {
        assert.equal(where.Legal, false);
        return where.ID === 5
          ? { FirstName: "Person", LastName: "Recorder" }
          : null;
      },
    },
    tbl_WarehousesTransaction: {
      create: async ({ data }: { data: { RecordedBy?: string | null } }) =>
        writes.push(data),
      update: async ({ data }: { data: { RecordedBy?: string | null } }) =>
        writes.push(data),
    },
  });
  const update = loader.load("@/features/seed-warehousing/actions")
    .updateSeedWarehousing as Action;
  const create = loader.load("@/features/seed-warehousing/actions")
    .createSeedWarehousing as Action;
  const data = {
    SeedPackageID: 1,
    WarehouseID: 1,
    TransactionType: true,
    PackageQuantity: 2,
  };
  assert.equal((await create({ ...data, RecordedByPersonID: 5 })).status, "ok");
  assert.ok(
    (await update(1, { ...data, RecordedByPersonID: 6 })).fieldErrors
      ?.RecordedByPersonID,
  );
  assert.equal(
    (await update(1, { ...data, RecordedByPersonID: 5 })).status,
    "ok",
  );
  assert.equal((await update(1, data)).status, "ok");
  assert.equal(
    (await update(1, { ...data, RecordedByPersonID: null })).status,
    "ok",
  );
  assert.deepEqual(
    writes.map(({ RecordedBy }) => RecordedBy),
    ["Person Recorder", "Person Recorder", undefined, null],
  );
});
