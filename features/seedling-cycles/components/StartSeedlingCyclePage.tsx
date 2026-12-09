import { getGreenhousesForSelect, getStartSeedlingCycles } from "../actions";
import { getProductionOrderOptions } from "@/features/orders/actions";
import StartSeedlingCycleTable from "./StartSeedlingCycleTable";

export default async function StartSeedlingCyclePage() {
  const [data, orders, greenhouses] = await Promise.all([
    getStartSeedlingCycles(),
    getProductionOrderOptions(),
    getGreenhousesForSelect(),
  ]);

  return (
    <div className="dashboard-page">
      <StartSeedlingCycleTable
        data={data}
        orders={orders}
        greenhouses={greenhouses}
      />
    </div>
  );
}
