import assert from "node:assert/strict";
import { test } from "node:test";
import { createServerLoader } from "./helpers/server-loader";
import type * as Http from "../features/orders/server/documents-http";
import type * as Documents from "../features/orders/server/documents";
import type * as OrderDelete from "../features/orders/server/delete";
import {
  attachmentDisposition,
  validDocumentContent,
  documentMimeMatches,
} from "../features/orders/server/document-policy";

const base = "http://localhost:3001/api/orders/documents";
const pdf = "%PDF-1.7\nfixture\n%%EOF\n";
const orderInput = {
  CustomerPersonID: 1,
  ManagerPersonID: 2,
  SupplierID: 5,
  OrderCount: 12,
};
const field = { name: "قرارداد.pdf", type: "قرارداد", description: "" };
function upload({
  files = [pdf],
  remove = [],
  edit = [],
  values = orderInput,
}: {
  files?: string[];
  remove?: number[];
  edit?: Array<typeof field & { id: number }>;
  values?: typeof orderInput;
} = {}) {
  const form = new FormData();
  form.set("order", JSON.stringify(values));
  form.set(
    "documents",
    JSON.stringify({ add: files.map(() => field), remove, edit }),
  );
  for (const content of files)
    form.append(
      "file",
      new File([content], "fixture.pdf", { type: "application/pdf" }),
    );
  return form;
}
function write(
  method: "PUT" | "POST",
  url = base,
  token?: string,
  body?: FormData,
) {
  return new Request(url, {
    method,
    headers: {
      Origin: "http://localhost:3001",
      "Sec-Fetch-Site": "same-origin",
      ...(token ? { "X-Order-Submission": token } : {}),
    },
    body,
  });
}
async function token(http: typeof Http, url = base) {
  const response = await http.startDocumentSubmission(write("PUT", url));
  assert.equal(response.status, 200);
  return ((await response.json()) as { token: string }).token;
}
test("checks file formats, content and a safe Persian download filename", () => {
  assert.equal(validDocumentContent("pdf", Buffer.from(pdf)), true);
  assert.equal(validDocumentContent("pdf", Buffer.from("plain text")), false);
  assert.equal(validDocumentContent("docx", Buffer.from("plain text")), false);
  assert.equal(validDocumentContent("png", Buffer.from("plain text")), false);
  assert.equal(documentMimeMatches("png", "text/plain"), false);
  const header = attachmentDisposition("قرارداد.pdf", "pdf");
  assert.ok(header.startsWith("attachment;"));
  assert.ok(decodeURIComponent(header).endsWith("قرارداد.pdf"));
});

test("authenticated scoped downloads return identical bytes; missing ownership returns 404", async () => {
  const visits: unknown[] = [];
  const db = {
    tbl_OrderDocuments: {
      findFirst: async ({
        where,
        select,
      }: {
        where: { ID: number; OrderID: number };
        select: unknown;
      }) => {
        visits.push({ where, select });
        return where.ID === 7 && where.OrderID === 9
          ? {
              FileContent: Buffer.from(pdf),
              FileExtension: "pdf",
              DocumentName: "قرارداد",
            }
          : null;
      },
    },
  };
  const guest = createServerLoader(db, null).load(
    "@/features/orders/server/documents-http",
  ) as typeof Http;
  assert.equal(
    (
      await guest.listOrDownloadDocuments(
        new Request(base + "?orderId=9&documentId=7"),
      )
    ).status,
    401,
  );
  assert.equal((await guest.startDocumentSubmission(write("PUT"))).status, 401);
  assert.equal(visits.length, 0);
  const http = createServerLoader(db).load(
    "@/features/orders/server/documents-http",
  ) as typeof Http;
  const valid = await http.listOrDownloadDocuments(
    new Request(base + "?orderId=9&documentId=7"),
  );
  assert.equal(valid.status, 200);
  assert.equal(valid.headers.get("cache-control"), "private, no-store");
  assert.match(valid.headers.get("content-disposition") ?? "", /attachment/);
  assert.deepEqual(Buffer.from(await valid.arrayBuffer()), Buffer.from(pdf));
  assert.equal(
    (
      await http.listOrDownloadDocuments(
        new Request(base + "?orderId=10&documentId=7"),
      )
    ).status,
    404,
  );
});

test("orders and documents share a transaction; request replay does not create either twice", async () => {
  let orders = 0;
  let documents = 0;
  const tx = {
    $queryRaw: async () => [{ lastNumber: orders }],
    tbl_People_Companies: { findUnique: async () => ({ Legal: false }) },
    tbl_Orders: {
      findMany: async () => [],
      findFirst: async () => null,
      create: async () => {
        orders++;
        return { ID: orders, OrderCode: "O-0001" };
      },
    },
    tbl_OrderDocuments: {
      count: async () => 0,
      create: async ({
        data,
      }: {
        data: { FileContent: Buffer; OrderID: number };
      }) => {
        assert.equal(data.OrderID, orders);
        assert.deepEqual(data.FileContent, Buffer.from(pdf));
        documents++;
      },
    },
  };
  const { load } = createServerLoader({
    $transaction: async (work: (db: typeof tx) => Promise<unknown>) => work(tx),
  });
  const http = load("@/features/orders/server/documents-http") as typeof Http;
  assert.equal(
    (await http.startDocumentSubmission(new Request(base, { method: "PUT" })))
      .status,
    403,
  );
  for (const count of [0, 1, 2]) {
    const id = await token(http);
    assert.equal(
      (
        await http.saveWithDocuments(
          write(
            "POST",
            base,
            id,
            upload({ files: Array<string>(count).fill(pdf) }),
          ),
        )
      ).status,
      200,
    );
    assert.equal(
      (await http.saveWithDocuments(write("POST", base, id, upload()))).status,
      200,
    );
  }
  assert.equal(orders, 3);
  assert.equal(documents, 3);
});

test("rejects excessive, invalid and contradictory file changes before writing", async () => {
  const { load } = createServerLoader({});
  const documents = load(
    "@/features/orders/server/documents",
  ) as typeof Documents;
  await assert.rejects(
    documents.prepareDocumentChanges(upload({ files: ["plain text"] }), true),
    { name: "InputValidationError" },
  );
  const tooLarge = "x".repeat(documents.documentLimits.fileBytes + 1);
  await assert.rejects(
    documents.prepareDocumentChanges(upload({ files: [tooLarge] }), true),
    { name: "InputValidationError" },
  );
  await assert.rejects(
    documents.prepareDocumentChanges(upload({ remove: [1] }), true),
    { name: "InputValidationError" },
  );
  await assert.rejects(
    documents.prepareDocumentChanges(
      upload({ files: [], remove: [1], edit: [{ ...field, id: 1 }] }),
      false,
    ),
    { name: "InputValidationError" },
  );
});

test("a removal is scoped to the current order; a missing document rolls the operation back", async () => {
  const queries: unknown[] = [];
  let updates = 0;
  let rolledBack = false;
  const tx = {
    tbl_People_Companies: { findUnique: async () => ({ Legal: false }) },
    tbl_Orders: {
      update: async () => {
        updates++;
        return { ID: 3 };
      },
    },
    tbl_OrderDocuments: {
      deleteMany: async (query: unknown) => {
        queries.push(query);
        return { count: 0 };
      },
    },
  };
  const { load } = createServerLoader({
    $transaction: async (operation: (db: typeof tx) => Promise<unknown>) => {
      try {
        return await operation(tx);
      } catch (error) {
        rolledBack = true;
        throw error;
      }
    },
  });
  const http = load("@/features/orders/server/documents-http") as typeof Http;
  const url = base + "?orderId=3";
  const id = await token(http, url);
  assert.equal(
    (
      await http.saveWithDocuments(
        write("POST", url, id, upload({ files: [] })),
      )
    ).status,
    200,
  );
  assert.deepEqual(queries, []);
  const second = await token(http, url);
  assert.equal(
    (
      await http.saveWithDocuments(
        write("POST", url, second, upload({ files: [], remove: [7] })),
      )
    ).status,
    400,
  );
  assert.deepEqual(queries, [{ where: { OrderID: 3, ID: { in: [7] } } }]);
  assert.equal(updates, 2);
  assert.equal(rolledBack, true);
});

test("an order with a document cannot be deleted implicitly", async () => {
  let deletions = 0;
  const db = {
    tbl_OrderTrayRFID: { findFirst: async () => null },
    tbl_OrderDocuments: { findFirst: async () => ({ ID: 2 }) },
    tbl_Orders: {
      delete: async () => {
        deletions++;
      },
    },
  };
  const { load } = createServerLoader({
    $transaction: async (work: (tx: typeof db) => Promise<unknown>) => work(db),
  });
  const actions = load("@/features/orders/server/delete") as typeof OrderDelete;
  const result = await actions.deleteOrder(1);
  assert.equal(result.status, "error");
  assert.match(result.message, /سند دارد/);
  assert.equal(deletions, 0);
});

test("document metadata is read fresh for the same order after additions and removals", async () => {
  const records = new Map<number, string>([[1, "قرارداد"]]);
  const { load } = createServerLoader({
    tbl_Orders: { findUnique: async () => ({ ID: 3 }) },
    tbl_OrderDocuments: {
      findMany: async ({
        where,
        select,
      }: {
        where: { OrderID: number };
        select: Record<string, boolean>;
      }) => {
        assert.equal(where.OrderID, 3);
        assert.equal(select.FileContent, undefined);
        return Array.from(records, ([ID, DocumentName]) => ({
          ID,
          DocumentName,
          DocumentType: null,
          FileExtension: "pdf",
          FileSizeBytes: BigInt(1024),
          UploadedAt: null,
          Description: null,
        }));
      },
    },
  });
  const http = load("@/features/orders/server/documents-http") as typeof Http;
  const url = base + "?orderId=3";
  async function expectNames(names: string[]) {
    const response = await http.listOrDownloadDocuments(new Request(url));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const { documents } = (await response.json()) as {
      documents: { name: string; size: string }[];
    };
    assert.deepEqual(
      documents.map(({ name }) => name),
      names,
    );
    assert.ok(documents.every(({ size }) => size === "1024"));
  }
  await expectNames(["قرارداد"]);
  records.set(2, "فاکتور");
  await expectNames(["قرارداد", "فاکتور"]);
  records.delete(1);
  await expectNames(["فاکتور"]);
});
