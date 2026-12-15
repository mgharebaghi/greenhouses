import { recordIdSchema } from "@/shared/validation/input";
import { z } from "zod";

export const productionTrayFields = {
  TrayID: recordIdSchema,
  TrayRevision: z.string().min(1).max(2048),
};
