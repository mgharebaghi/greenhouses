import "server-only";
import type { Prisma } from "@/app/generated/prisma";
import { InputValidationError } from "@/shared/validation/input";
import {
  naturalPersonName,
  personDisplayName,
  type PersonName,
} from "../domain/name";
import type { PersonChoice } from "../types/options";

export const naturalPersonWhere = {
  Legal: false,
} satisfies Prisma.Tbl_People_CompaniesWhereInput;

type PeopleKind = "natural" | "both";
async function findNaturalPerson(db: Prisma.TransactionClient, id: number) {
  return db.tbl_People_Companies.findFirst({
    where: { ID: id, ...naturalPersonWhere },
    select: { FirstName: true, LastName: true },
  });
}

export async function naturalNameOptions(
  db: Prisma.TransactionClient,
  maximumLength?: number,
): Promise<PersonChoice[]> {
  const people = await db.tbl_People_Companies.findMany({
    where: naturalPersonWhere,
    select: { ID: true, FirstName: true, LastName: true, NationalCode: true },
    orderBy: [{ FirstName: "asc" }, { LastName: "asc" }, { ID: "asc" }],
  });
  return people.flatMap((person) => {
    const name = naturalPersonName(person);
    return name && (maximumLength == null || name.length <= maximumLength)
      ? [
          {
            id: person.ID,
            label: name,
            legal: false,
            nationalCode: person.NationalCode,
          },
        ]
      : [];
  });
}

export async function resolveNaturalName(
  db: Prisma.TransactionClient,
  id: number | null | undefined,
  field: string,
) {
  if (id == null) return id;
  const person = await findNaturalPerson(db, id);
  const name = person ? naturalPersonName(person) : "";
  if (!name || name.length > 150) {
    throw new InputValidationError({
      [field]: ["یک شخص حقیقی با نام معتبر انتخاب کنید."],
    });
  }
  return name;
}

export const personNameSelect = {
  Legal: true,
  CompanyName: true,
  FirstName: true,
  LastName: true,
} as const;

export const registryChoiceSelect = {
  ID: true,
  ...personNameSelect,
  NationalCode: true,
} as const;

export function registryPersonChoice(
  person: PersonName & { ID: number; NationalCode: string | null },
): PersonChoice {
  return {
    id: person.ID,
    label: personDisplayName(person) || "بدون نام",
    nationalCode: person.NationalCode,
    legal: person.Legal,
  };
}

export const personWithCodeSelect = {
  ...personNameSelect,
  NationalCode: true,
} satisfies Prisma.Tbl_People_CompaniesSelect;

// Preserve the read DTO shape without exposing registry internals.
export function toPersonNameDTO<T extends PersonName>(person: T | null) {
  if (!person) return null;
  const { Legal, CompanyName, ...fields } = person;
  return {
    ...fields,
    FirstName:
      Legal === true
        ? personDisplayName({
            Legal,
            CompanyName,
            FirstName: fields.FirstName,
            LastName: fields.LastName,
          })
        : fields.FirstName,
    LastName: Legal === true ? "" : fields.LastName,
  };
}

export async function loadRegistryOptions(
  db: Prisma.TransactionClient,
  kind: PeopleKind,
  { includePersonCode = false }: { includePersonCode?: boolean } = {},
): Promise<(PersonChoice & { personCode?: string | null })[]> {
  const people = await db.tbl_People_Companies.findMany({
    where: kind === "natural" ? naturalPersonWhere : { Legal: { not: null } },
    select: { ...registryChoiceSelect, PersonCode: includePersonCode },
    orderBy: [{ LastName: "asc" }, { FirstName: "asc" }, { ID: "asc" }],
  });
  return people.map((person) => ({
    ...registryPersonChoice(person),
    ...(includePersonCode ? { personCode: person.PersonCode } : {}),
  }));
}

export async function requirePersonId(
  tx: Prisma.TransactionClient,
  id: number,
  options: {
    kind: PeopleKind;
    field: string;
    acceptsPost?: (postName: string | null | undefined) => boolean;
  },
) {
  const fail = (message: string) =>
    new InputValidationError({ [options.field]: [message] });
  const person = await tx.tbl_People_Companies.findUnique({
    where: { ID: id },
    select: {
      Legal: true,
      Tbl_PeoplePosts: options.acceptsPost
        ? { select: { PostName: true } }
        : undefined,
    },
  });
  if (
    !person ||
    person.Legal == null ||
    (options.kind === "natural" && person.Legal !== false)
  ) {
    throw fail(
      options.kind === "natural"
        ? "یک شخص حقیقی معتبر انتخاب کنید."
        : "یک شخص معتبر انتخاب کنید.",
    );
  }
  if (
    options.acceptsPost &&
    !options.acceptsPost(person.Tbl_PeoplePosts?.PostName)
  ) {
    throw fail("یک شخص با سمت «پیوند زن» انتخاب کنید.");
  }
  return id;
}
