import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Table from "@/shared/components/Table";

test("shared table keeps the supplied server page and displays the overall total", () => {
  const dataSource = [{ ID: 31, code: "ABCD" }];
  const props = {
    dataSource,
    columns: [{ key: "code", dataIndex: "code", title: "کد تگ" }],
    rowKey: "ID",
    pagination: { current: 2, pageSize: 20 },
  };
  const render = (remote?: { total: number; onChange: () => void }) =>
    renderToStaticMarkup(
      createElement(Table<(typeof dataSource)[number]>, { ...props, remote }),
    );
  const html = render({ total: 31, onChange: () => {} });
  for (const label of [
    "ABCD",
    "صفحهٔ ۲ از ۲",
    "جست‌وجو در همهٔ فیلدها",
    "تعداد ردیف در هر صفحه",
    "مرتب‌سازی بر اساس",
  ])
    assert.ok(html.includes(label), label);
  const local = render();
  assert.ok(local.includes("صفحهٔ ۱ از ۱"));
  assert.ok(local.includes("ABCD"));
});
