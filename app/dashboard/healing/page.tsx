import {
  listHealing,
  listHealingTrays,
  selectHealingTrays,
  saveHealingBatch,
  editHealing,
  deleteHealing,
  listHealingRooms,
} from "@/features/healing/actions";
import TrayPhasePage from "@/features/tray-phases/components/TrayPhasePage";
import { dashboardTitles } from "@/shared/navigation/dashboard-titles";

export const metadata = { title: dashboardTitles["/dashboard/healing"] };

export default async function Page() {
  const listing = listHealing({
    page: 1,
    pageSize: 20,
    search: "",
    sortField: null,
    sortOrder: null,
    roomId: null,
    status: null,
  });
  const [initial, roomResult] = await Promise.all([
    listing,
    listHealingRooms(),
  ]);
  return (
    <TrayPhasePage
      phase="healing"
      initial={initial}
      roomResult={roomResult}
      actions={{
        list: listHealing,
        trays: listHealingTrays,
        select: selectHealingTrays,
        save: saveHealingBatch,
        edit: editHealing,
        remove: deleteHealing,
      }}
    />
  );
}
