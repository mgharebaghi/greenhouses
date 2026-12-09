import "server-only";
import type { Prisma } from "@/app/generated/prisma";
import { cache } from "react";
import { prisma } from "@/server/db/prisma";
import { toLatinDigits } from "@/shared/utils/digits";
import { InputValidationError } from "@/shared/validation/input";
import type { PersonChoice, PersonOption } from "../types/options";

export const naturalPersonWhere = {
  Legal: false,
} satisfies Prisma.Tbl_People_CompaniesWhereInput;

type PeopleKind = "natural" | "both";
type LegacyIdentity = { ID: number; NationalCode: string | null };
type PersonName = {
  Legal: boolean | null;
  CompanyName: string | null;
  FirstName: string | null;
  LastName: string | null;
};

function personalCode(value: string | null) {
  const code = toLatinDigits(value?.trim() ?? "");
  return /^\d{10}$/.test(code) ? code : null;
}

export function registryPersonName(person: PersonName) {
  return person.Legal === true
    ? (person.CompanyName?.trim() ?? "")
    : naturalPersonName(person);
}

export function naturalPersonName(
  person: Pick<PersonName, "FirstName" | "LastName">,
) {
  return [person.FirstName?.trim(), person.LastName?.trim()]
    .filter(Boolean)
    .join(" ");
}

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

const registryIdentity = {
  Legal: true,
  CompanyName: true,
  FirstName: true,
  LastName: true,
} as const;

export const registryChoiceSelect = {
  ID: true,
  ...registryIdentity,
  NationalCode: true,
} as const;

export function registryPersonChoice(
  person: PersonName & { ID: number; NationalCode: string | null },
): PersonChoice {
  return {
    id: person.ID,
    label: registryPersonName(person) || "بدون نام",
    nationalCode: person.NationalCode,
    legal: person.Legal,
  };
}

// Allow an older database to serve the same pages while the additive migration is pending.
export const hasPersonRegistryLink = cache(async () => {
  const [result] = await prisma.$queryRaw<{ available: number }[]>`
    SELECT CASE WHEN OBJECT_ID(N'dbo.Tbl_PersonRegistryLink', N'U') IS NULL
      THEN 0 ELSE 1 END AS available
  `;
  return result?.available === 1;
});

const registryLegacyLink = { select: { LegacyPersonID: true } } as const;
const legacyRegistryLink = { select: { RegistryPersonID: true } } as const;

export async function loadRegistryOptions(
  db: Prisma.TransactionClient,
  kind: PeopleKind,
  {
    postIds,
    includePersonCode = false,
  }: {
    postIds?: number[];
    includePersonCode?: boolean;
  } = {},
): Promise<(PersonOption & { personCode?: string | null })[]> {
  const linked = await hasPersonRegistryLink();
  const [people, legacy] = await Promise.all([
    db.tbl_People_Companies.findMany({
      where: {
        ...(kind === "natural" ? naturalPersonWhere : { Legal: { not: null } }),
        ...(postIds ? { PostID: { in: postIds } } : {}),
      },
      select: {
        ...registryChoiceSelect,
        PersonCode: includePersonCode,
        LegacyLink: linked ? registryLegacyLink : undefined,
      },
      orderBy: [{ LastName: "asc" }, { FirstName: "asc" }, { ID: "asc" }],
    }),
    db.tbl_People.findMany({
      where: { NationalCode: { not: null } },
      select: {
        ID: true,
        NationalCode: true,
        RegistryLink: linked ? legacyRegistryLink : undefined,
      },
    }),
  ]);
  const counts = new Map<string, number>();
  const legacyIds = new Map<string, number | null>();
  for (const person of people) {
    const code =
      person.Legal === true ? null : personalCode(person.NationalCode);
    if (code) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  for (const person of legacy) {
    const code = personalCode(person.NationalCode);
    if (code)
      legacyIds.set(
        code,
        person.RegistryLink || legacyIds.has(code) ? null : person.ID,
      );
  }
  return people.map((person) => {
    const code =
      person.Legal === true ? null : personalCode(person.NationalCode);
    return {
      ...registryPersonChoice(person),
      legacyId:
        person.LegacyLink?.LegacyPersonID ??
        (code && counts.get(code) === 1 ? (legacyIds.get(code) ?? null) : null),
      ...(includePersonCode ? { personCode: person.PersonCode } : {}),
    };
  });
}

export async function resolveRegistryReference(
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
  const linked = await hasPersonRegistryLink();
  const person = await tx.tbl_People_Companies.findUnique({
    where: { ID: id },
    select: {
      ...registryIdentity,
      NationalCode: true,
      PersonCode: true,
      PostID: true,
      Tbl_PeoplePosts: { select: { PostName: true } },
      LegacyLink: linked ? registryLegacyLink : undefined,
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
  if (person.LegacyLink) return person.LegacyLink.LegacyPersonID;

  let legacyId: number | undefined;
  const code = person.Legal === true ? null : personalCode(person.NationalCode);
  if (!linked && !code) {
    throw fail(
      person.Legal === true
        ? "ثبت ارجاع به شخص حقوقی پس از به‌روزرسانی جدول ارتباط اشخاص در دیتابیس امکان‌پذیر است."
        : "کد ملی معتبر شخص را تکمیل کنید یا جدول ارتباط اشخاص را در دیتابیس به‌روزرسانی کنید.",
    );
  }
  if (code) {
    const [registry, legacy] = await Promise.all([
      tx.tbl_People_Companies.findMany({
        where: {
          OR: [{ Legal: false }, { Legal: null }],
          ID: { not: id },
          NationalCode: { not: null },
        },
        select: { NationalCode: true },
      }),
      tx.tbl_People.findMany({
        where: { NationalCode: { not: null } },
        select: {
          ID: true,
          NationalCode: true,
          RegistryLink: linked ? legacyRegistryLink : undefined,
        },
      }),
    ]);
    const matches = legacy.filter(
      (candidate: LegacyIdentity) =>
        personalCode(candidate.NationalCode) === code,
    );
    if (
      matches.length > 1 ||
      matches[0]?.RegistryLink ||
      registry.some(
        (candidate) => personalCode(candidate.NationalCode) === code,
      )
    ) {
      throw fail(
        "کد ملی در پروندهٔ اشخاص تکراری است و هویت شخص قابل تشخیص نیست.",
      );
    }
    legacyId = matches[0]?.ID;
  }

  if (legacyId === undefined) {
    const company = person.Legal === true ? registryPersonName(person) : null;
    if (company === "") throw fail("نام شرکت را در بخش اشخاص تکمیل کنید.");
    const legacy = await tx.tbl_People.create({
      data: {
        FirstName: company == null ? person.FirstName : company.slice(0, 150),
        LastName:
          company == null ? person.LastName : company.slice(150) || null,
        NationalCode: code,
        PersonCode: person.PersonCode,
        PostID: person.PostID,
      },
      select: { ID: true },
    });
    legacyId = legacy.ID;
  }
  if (linked) {
    await tx.personRegistryLink.create({
      data: { RegistryPersonID: id, LegacyPersonID: legacyId },
    });
  }
  return legacyId;
}

export function linkedPersonNameSelect(linked: boolean) {
  return {
    FirstName: true,
    LastName: true,
    RegistryLink: linked
      ? { select: { RegistryPerson: { select: registryIdentity } } }
      : undefined,
  } satisfies Prisma.Tbl_PeopleSelect;
}

type LinkProjection<T> = { RegistryPerson: T } | { RegistryPersonID: number };
type LinkedPerson<T = PersonName> = Pick<
  PersonName,
  "FirstName" | "LastName"
> & {
  RegistryLink?: LinkProjection<T> | null;
};

function linkedRegistryPerson<T>(link: LinkProjection<T> | null | undefined) {
  return link && "RegistryPerson" in link ? link.RegistryPerson : undefined;
}

export function displayLinkedPerson<T extends LinkedPerson>(person: T | null) {
  if (!person) return null;
  const { RegistryLink, ...fields } = person;
  const registry = linkedRegistryPerson(RegistryLink);
  if (!registry) return fields;
  return {
    ...fields,
    FirstName:
      registry.Legal === true
        ? registryPersonName(registry)
        : registry.FirstName,
    LastName: registry.Legal === true ? "" : registry.LastName,
  };
}

export function linkedPersonWithCodeSelect(linked: boolean) {
  return {
    ...linkedPersonNameSelect(linked),
    NationalCode: true,
    RegistryLink: linked
      ? {
          select: {
            RegistryPerson: {
              select: { ...registryIdentity, NationalCode: true },
            },
          },
        }
      : undefined,
  } satisfies Prisma.Tbl_PeopleSelect;
}

export function displayLinkedPersonWithCode<
  T extends LinkedPerson<PersonName & { NationalCode: string | null }> & {
    NationalCode: string | null;
  },
>(person: T | null) {
  if (!person) return null;
  const display = displayLinkedPerson(person)!;
  return {
    ...display,
    NationalCode:
      linkedRegistryPerson(person.RegistryLink)?.NationalCode ??
      person.NationalCode,
  };
}
