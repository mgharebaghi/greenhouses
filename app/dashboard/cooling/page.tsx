import {
  listCooling,
  listCoolingTrays,
  selectCoolingTrays,
  saveCoolingBatch,
  editCooling,
  deleteCooling,
} from "@/features/cooling/actions";
import TrayPhasePage from "@/features/tray-phases/components/TrayPhasePage";
import { dashboardTitles } from "@/shared/navigation/dashboard-titles";

export const metadata = { title: dashboardTitles["/dashboard/cooling"] };

export default async function Page() {
  const listing = listCooling({
    page: 1,
    pageSize: 20,
    search: "",
    sortField: null,
    sortOrder: null,
    roomId: null,
    status: null,
  });
  const initial = await listing;
  return (
    <TrayPhasePage
      phase="cooling"
      initial={initial}
      actions={{
        list: listCooling,
        trays: listCoolingTrays,
        select: selectCoolingTrays,
        save: saveCoolingBatch,
        edit: editCooling,
        remove: deleteCooling,
      }}
    />
  );
}
