import { registry } from "@/features/rfid/actions";
import Registry from "@/features/rfid/components/Registry";
export const metadata = { title: "تگ‌های RFID" };
export default async function Page() {
  return <Registry {...await registry()} />;
}
