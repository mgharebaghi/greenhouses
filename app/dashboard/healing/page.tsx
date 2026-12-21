import { listHealing, listHealingRooms } from "@/features/healing/actions";
import HealingPage from "@/features/healing/components/HealingPage";
import { dashboardTitles } from "@/shared/navigation/dashboard-titles";

export const metadata = { title: dashboardTitles["/dashboard/healing"] };

export default async function Page() {
  const [roomResult, initial] = await Promise.all([
    listHealingRooms(),
    listHealing({
      page: 1,
      pageSize: 20,
      search: "",
      sortField: null,
      sortOrder: null,
      roomId: null,
      status: null,
    }),
  ]);
  return <HealingPage roomResult={roomResult} initial={initial} />;
}
