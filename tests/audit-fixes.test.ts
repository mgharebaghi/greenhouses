import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { publicSupplierLicense } from "@/features/orders/domain/public-certificate";
import type { PeopleDeleteResponse } from "@/features/people/server/delete";
import { createServerLoader } from "./helpers/server-loader";

test("dependent people cannot be deleted and receive a readable message", async () => {
  const loader = createServerLoader({
    tbl_People_Companies: {
      delete: async () => {
        throw Object.assign(new Error("internal constraint metadata"), {
          code: "P2003",
        });
      },
    },
  });
  const remove = loader.load("@/features/people/actions").deletePerson as (
    id: number,
  ) => Promise<PeopleDeleteResponse>;
  const result = await remove(1);
  assert.equal(result.status, "error");
  assert.match(result.message, /سوابق ثبت‌شده/);
  assert.doesNotMatch(result.message, /P2003|constraint|metadata/);
  assert.deepEqual(loader.invalidations, []);
});

test("an independent person still deletes and refreshes the people list", async () => {
  const loader = createServerLoader({
    tbl_People_Companies: {
      delete: async ({ where }: { where: { ID: number } }) => {
        assert.equal(where.ID, 12);
        return { ID: 12 };
      },
    },
  });
  const remove = loader.load("@/features/people/actions").deletePerson as (
    id: number,
  ) => Promise<PeopleDeleteResponse>;
  assert.equal((await remove(12)).status, "ok");
  assert.deepEqual(loader.invalidations, ["/dashboard/people"]);
});

test("the public certificate displays only an actual license number or the missing-data label", () => {
  for (const license of [null, undefined, "", " \t "]) {
    assert.equal(publicSupplierLicense(license), "ثبت نشده");
  }
  assert.equal(publicSupplierLicense("  ۰۰۱۲۳-الف  "), "۰۰۱۲۳-الف");
  const page = fs.readFileSync("app/public/scan/orders/[id]/page.tsx", "utf8");
  assert.match(
    page,
    /publicSupplierLicense\(order\.supplier\?\.LicenseNumber\)/,
  );
  assert.doesNotMatch(page, /P-88432-FA/);
});

test("the final Prisma registry maps only live tables and protects operational references", () => {
  const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
  assert.doesNotMatch(
    schema,
    /\b(?:Tbl_People|Tbl_PersonRegistryLink|PersonRegistryLink|LegacyLink|RegistryLink)\b/i,
  );

  const references = [
    ["Tbl_Orders", "CustomerID", "Tbl_People_Companies"],
    ["Tbl_Orders", "ProjectManager", "Tbl_People_Companies"],
    ["Tbl_Greenhouses", "OwnerID", "Tbl_People_Companies"],
    ["Tbl_SeedPlanting", "TechnicianID", "Tbl_People_Companies"],
    ["Tbl_GraftingOperation", "GraftingTechnicianID", "Tbl_People_Companies"],
    ["Tbl_GraftWorkers", "GraftWorkerID", "Tbl_People_Companies"],
    ["Tbl_Suppliers", "People_CompaniesID", "Tbl_People_Companies"],
    ["Tbl_Orders", "SupplierID", "Tbl_Suppliers"],
  ] as const;

  for (const [table, column, target] of references) {
    const model = schema.split("model " + table + " {")[1]?.split("\n}")[0];
    const relation = model
      ?.split("\n")
      .find((line) => line.includes("fields: [" + column + "]"));
    const location = table + "." + column;
    assert.ok(relation, location);
    assert.equal(
      relation.trim().split(/\s+/)[1]?.replace(/\?$/, ""),
      target,
      location,
    );
    assert.match(
      relation,
      /references: \[ID\], onDelete: NoAction, onUpdate: NoAction/,
      location,
    );
  }
});

test("Docker build context excludes local environment files without requiring them for build", () => {
  const rules = fs
    .readFileSync(".dockerignore", "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim());
  for (const pattern of [
    "**/.env",
    "**/.env.*",
    "**/*.env",
    "**/docker.local.env",
    "**/.envrc",
  ]) {
    assert.ok(rules.includes(pattern), "Missing Docker exclusion: " + pattern);
  }
  const dockerfile = fs.readFileSync("Dockerfile", "utf8");
  assert.match(dockerfile, /RUN npx prisma generate/);
  assert.match(dockerfile, /RUN npm run build/);
  assert.doesNotMatch(
    dockerfile,
    /^\s*(?:COPY|ADD)\s+[^\n]*(?:\.env\b|\.pem\b)/im,
  );
  assert.doesNotMatch(
    dockerfile,
    /prisma\s+(?:migrate\s+(?:deploy|reset|dev)|db\s+push)/i,
  );
});
