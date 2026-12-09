import { z } from "zod";
import { normalizeIranianPhone } from "@/shared/utils/phone";
import type { PeopleReadDTO } from "../types";

export const personReadSelection = {
  ID: true,
  Legal: true,
  FirstName: true,
  LastName: true,
  PersonCode: true,
  NationalCode: true,
  PhoneNumber: true,
  EmailAddress: true,
  Profession: true,
  CompanyName: true,
  CompanyEconomicCode: true,
  CompanyRegistrationCode: true,
  Tbl_PeoplePosts: { select: { PostName: true, ID: true } },
} as const;

const peoplePostSchema = z.object({
  PostName: z.string().nullable(),
  ID: z.number(),
});

const databaseItemsSchema = z.object({
  ID: z.number(),
  Legal: z.boolean().nullable(),
  FirstName: z.string().nullable(),
  LastName: z.string().nullable(),
  PersonCode: z.string().nullable(),
  NationalCode: z.string().nullable(),
  PhoneNumber: z.string().transform(normalizeIranianPhone).nullable(),
  EmailAddress: z.string().nullable(),
  Profession: z.string().nullable(),
  CompanyName: z.string().nullable(),
  CompanyEconomicCode: z.string().nullable(),
  CompanyRegistrationCode: z.string().nullable(),
  Tbl_PeoplePosts: peoplePostSchema.nullable(),
});

export const peopleReadDTO = databaseItemsSchema.transform<PeopleReadDTO>(
  ({ Tbl_PeoplePosts: post, ...item }) => {
    return {
      ...item,
      PostName: post?.PostName ?? null,
      PostID: post?.ID ?? null,
    };
  },
);
