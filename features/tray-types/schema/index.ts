import {
  optionalCount,
  optionalId,
  optionalText,
} from "@/shared/validation/input";
import { z } from "zod";

export const TRAY_TYPE_NAME_MAX = 150;
export const TRAY_MATERIAL_MAX = 100;

const textOrNull = (max: number) =>
  z
    .preprocess(
      (value) => (typeof value === "string" ? value.trim() : value),
      optionalText(max),
    )
    .transform((value) => value || null);

export const trayTypeInputSchema = z.object({
  TrayTypeName: textOrNull(TRAY_TYPE_NAME_MAX),
  TrayMaterial: textOrNull(TRAY_MATERIAL_MAX),
  TrayHoleNumber: optionalCount.transform((value) => value ?? null),
  TrayHoleVolume: optionalCount.transform((value) => value ?? null),
  ProducerID: optionalId.transform((value) => value ?? null),
});

export type TrayTypeInput = z.output<typeof trayTypeInputSchema>;
