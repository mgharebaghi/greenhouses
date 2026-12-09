"use client";

import { Select } from "@/shared/components/FormControls";
import { useMemo, type ComponentProps } from "react";
import {
  matchesProductionOrder,
  productionOrderChoice,
} from "../domain/options";
import type { ProductionOrderOption } from "../types/options";

type Choice = ReturnType<typeof productionOrderChoice>;
type Props = Omit<ComponentProps<typeof Select<number, Choice>>, "options"> & {
  orders: ProductionOrderOption[];
};

function OrderMetadata({ order }: { order: Choice }) {
  return (
    <div className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 whitespace-normal text-xs text-(--ui-muted-text)">
      {order.date && (
        <span>
          تاریخ <bdi>{order.date}</bdi>
        </span>
      )}
      {order.quantity && (
        <span>
          تعداد <bdi>{order.quantity}</bdi>
        </span>
      )}
      {order.rootstock && (
        <span className="[overflow-wrap:anywhere]">
          پایه <bdi>{order.rootstock}</bdi>
        </span>
      )}
      {order.scion && (
        <span className="[overflow-wrap:anywhere]">
          پیوندک <bdi>{order.scion}</bdi>
        </span>
      )}
    </div>
  );
}

export default function ProductionOrderSelect({ orders, ...props }: Props) {
  const options = useMemo(() => orders.map(productionOrderChoice), [orders]);
  const selected = options.find((option) => option.value === props.value);

  return (
    <div className="grid min-w-0 gap-2">
      <Select<number, Choice>
        placeholder="جست‌وجوی کد، مشتری یا مشخصات سفارش"
        {...props}
        showSearch
        options={options}
        filterOption={(search, option) =>
          option != null && matchesProductionOrder(search, option.searchText)
        }
        optionRender={({ data }) => (
          <div className="min-w-0 space-y-1 py-1">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 whitespace-normal">
              <bdi className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                {data.code}
              </bdi>
              {data.customer && (
                <bdi className="font-semibold [overflow-wrap:anywhere]">
                  {data.customer}
                </bdi>
              )}
            </div>
            <OrderMetadata order={data} />
          </div>
        )}
      />
      {selected && <OrderMetadata order={selected} />}
    </div>
  );
}
