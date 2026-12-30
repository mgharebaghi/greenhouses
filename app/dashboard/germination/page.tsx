import {
  listGermination,
  listGerminationTrays,
  selectGerminationTrays,
  saveGerminationBatch,
  editGermination,
  deleteGermination,
} from "@/features/germination/actions";
import TrayPhasePage from "@/features/tray-phases/components/TrayPhasePage";
import { dashboardTitles } from "@/shared/navigation/dashboard-titles";

export const metadata = { title: dashboardTitles["/dashboard/germination"] };

export default async function Page() {
  const listing = listGermination({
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
      phase="germination"
      initial={initial}
      actions={{
        list: listGermination,
        trays: listGerminationTrays,
        select: selectGerminationTrays,
        save: saveGerminationBatch,
        edit: editGermination,
        remove: deleteGermination,
      }}
    />
  );
}
