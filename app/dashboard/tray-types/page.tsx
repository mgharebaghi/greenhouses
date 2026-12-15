import { getTrayTypes } from "@/features/tray-types/actions";
import TrayTypesClientPage from "@/features/tray-types/components/TrayTypesClientPage";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "انواع سینی" };

export default async function TrayTypesPage() {
  return <TrayTypesClientPage initialData={await getTrayTypes()} />;
}
