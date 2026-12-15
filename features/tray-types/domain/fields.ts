import { CELL_VOLUME_LABEL, CELL_VOLUME_UNIT } from "@/shared/domain/planting";

export const trayTypeFields = [
  { key: "TrayTypeName", label: "نام نوع سینی" },
  { key: "TrayMaterial", label: "جنس سینی" },
  { key: "TrayHoleNumber", label: "تعداد حفره" },
  {
    key: "TrayHoleVolume",
    label: `${CELL_VOLUME_LABEL} (${CELL_VOLUME_UNIT})`,
  },
  { key: "producerName", label: "تولیدکننده" },
] as const;
