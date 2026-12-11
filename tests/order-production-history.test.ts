import assert from "node:assert/strict";
import test from "node:test";
import { buildProductionHistory } from "../features/orders/domain/production-history";
import { createServerLoader } from "./helpers/server-loader";

test("order history follows workflow order even when recorded dates are out of sequence", async () => {
  const date = (day: string) => new Date(`${day}T00:00:00Z`);
  let reads = 0;
  const db = {
    tbl_Orders: {
      findUnique: async (query: { where: { ID: number } }) => {
        reads++;
        assert.equal(query.where.ID, 42);
        return {
          Tbl_SeedPlanting: [
            {
              ID: 1,
              SeedType: false,
              PlantingDate: date("2024-01-11"),
              GerminationDate: date("2024-01-03"),
              Tbl_Greenhouses: { GreenhouseName: "الف" },
            },
            {
              ID: 4,
              SeedType: true,
              PlantingDate: date("2024-01-12"),
              GerminationDate: date("2024-01-04"),
              Tbl_Greenhouses: { GreenhouseName: " — " },
            },
          ],
          Tbl_StartSeedlingCycle: [
            {
              ID: 2,
              SeedType: false,
              GerminationRoomExitDate: date("2024-01-07"),
              GreenhouseEntryDate: date("2024-01-07"),
              GreenhouseExitDate: date("2024-01-15"),
              SalonName: " A ",
              Tbl_Greenhouses: { GreenhouseName: "ب" },
            },
            {
              ID: 5,
              SeedType: true,
              GerminationRoomExitDate: date("2024-01-09"),
              GreenhouseEntryDate: date("2024-01-09"),
              GreenhouseExitDate: date("2024-01-16"),
              SalonName: "سالن ۱",
              Tbl_Greenhouses: { GreenhouseName: "ب" },
            },
          ],
          Tbl_GraftingOperation: [
            {
              ID: 3,
              ColdRoomExitDate: date("2024-01-17"),
              GraftingDate: date("2024-01-17"),
            },
          ],
        };
      },
    },
  };
  const getHistory = (loader: ReturnType<typeof createServerLoader>) =>
    loader.load("@/features/orders/actions").getOrderProductionHistory as (
      id: number,
    ) => Promise<ReturnType<typeof buildProductionHistory> | null>;

  await assert.rejects(getHistory(createServerLoader(db, null))(42));
  assert.equal(await getHistory(createServerLoader(db))(2_147_483_648), null);
  assert.equal(reads, 0);

  const history = await getHistory(createServerLoader(db))(42);
  assert.ok(history);
  assert.deepEqual(
    history.map(({ phase }) => phase),
    ["planting", "germination", "greenhouse", "cold-room", "grafting"],
  );
  assert.deepEqual(
    history.filter(({ current }) => current).map(({ phase }) => phase),
    ["grafting"],
  );
  assert.deepEqual(history[2], {
    phase: "greenhouse",
    locations: ["ب، سالن ۱", "ب، سالن A"],
    entryDate: "2024-01-07",
    exitDate: "2024-01-16",
    seeds: [
      {
        seedType: true,
        locations: ["ب، سالن ۱"],
        entryDate: "2024-01-09",
        exitDate: "2024-01-16",
      },
      {
        seedType: false,
        locations: ["ب، سالن A"],
        entryDate: "2024-01-07",
        exitDate: "2024-01-15",
      },
    ],
    current: false,
  });
  assert.equal(history[1].entryDate, "2024-01-03");
  assert.equal(history[1].exitDate, "2024-01-09");
  assert.equal(history[0].entryDate, "2024-01-11");
  assert.equal(history[0].exitDate, null);
  assert.deepEqual(history[0].locations, ["الف"]);
  assert.deepEqual(
    history[0].seeds.find(({ seedType }) => seedType)?.locations,
    [],
  );
  assert.equal(reads, 1);
});

test("seed dates stay independent when only one seed has a recorded exit", () => {
  const history = buildProductionHistory(
    [
      {
        phase: "germination",
        seedType: false,
        location: null,
        entryDate: "2024-02-01",
        exitDate: "2024-02-03",
      },
      {
        phase: "germination",
        seedType: true,
        location: null,
        entryDate: "2024-02-02",
        exitDate: null,
      },
      {
        phase: "greenhouse",
        seedType: false,
        location: null,
        entryDate: "2024-02-04",
        exitDate: null,
      },
    ],
    "2024-02-04",
  );

  assert.equal(history.find(({ current }) => current)?.phase, "greenhouse");
  assert.deepEqual(
    history
      .find(({ phase }) => phase === "germination")
      ?.seeds.map(({ seedType, entryDate, exitDate }) => [
        seedType,
        entryDate,
        exitDate,
      ]),
    [
      [false, "2024-02-01", "2024-02-03"],
      [true, "2024-02-02", null],
    ],
  );
});

test("an exit leaves the current location unknown until a later entry is reached", () => {
  const visits = [
    {
      phase: "greenhouse",
      location: null,
      entryDate: "2024-02-01",
      exitDate: "2024-02-20",
    },
    {
      phase: "greenhouse",
      location: null,
      entryDate: "2024-02-23",
      exitDate: null,
    },
  ] as const;
  const current = (today: string) =>
    buildProductionHistory([...visits], today).find((stage) => stage.current)
      ?.phase;
  assert.equal(current("2024-02-10"), "greenhouse");
  assert.equal(current("2024-02-20"), undefined);
  assert.equal(current("2024-02-23"), "greenhouse");
});
