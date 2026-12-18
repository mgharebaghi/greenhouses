import { z } from "zod";
export const types = ["EPC Gen2 (ISO 18000-6C)", "ISO 18000-6B"] as const;
export const statuses = ["فعال", "غیرفعال"] as const;
export const tagInput = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .max(100)
      .regex(/^(?:[A-F0-9]{2})+$/, "کد هگز معتبر وارد کنید"),
    kind: z.enum(types),
    status: z.enum(statuses),
    receipt: z.string().max(1024).optional(),
    directScan: z.boolean().optional(),
  })
  .strict();
export type TagRow = {
  ID: number;
  code: string;
  kind: string;
  status: string;
  added: string;
  last: string;
};
