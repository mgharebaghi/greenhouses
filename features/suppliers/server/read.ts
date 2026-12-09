"use server";
import { readError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import type { SupplierDTO, SupplierPersonOption } from "../types";
import type { PersonChoice } from "@/features/people/types/options";
import {
  registryChoiceSelect,
  registryPersonChoice,
} from "@/features/people/server/registry";
import { prisma } from "@/server/db/prisma";
import { supplierName } from "../domain/name";
import { supplierPhoneNumber } from "../schema";
import { serializeSupplier, supplierIdentitySelect } from "./person";

const supplierFields = {
  ID: true,
  People_CompaniesID: true,
  CompanyName: true,
  BrandName: true,
  SupplierCountry: true,
  SupplierCity: true,
  FirstName: true,
  LastName: true,
  ContactEmail: true,
  ContactTel: true,
  CompanyAddress: true,
  LicenseNumber: true,
} as const;

export async function getSuppliers(): Promise<SupplierDTO[]> {
  try {
    await requireSession();
    const suppliers = await prisma.tbl_Suppliers.findMany({
      select: {
        ...supplierFields,
        Tbl_People_Companies: supplierIdentitySelect.Tbl_People_Companies,
      },
      orderBy: { ID: "desc" },
    });
    return suppliers.map((supplier) => ({
      ...serializeSupplier(supplier),
      ContactTel:
        supplier.ContactTel == null
          ? null
          : supplierPhoneNumber(supplier.ContactTel, supplier.SupplierCountry),
    }));
  } catch (error) {
    throw readError(error);
  }
}

export async function getSupplierPeople(): Promise<SupplierPersonOption[]> {
  try {
    await requireSession();
    const people = await prisma.tbl_People_Companies.findMany({
      where: { Legal: { not: null } },
      select: registryChoiceSelect,
      orderBy: { ID: "desc" },
    });
    return people.map((person) => ({
      ...registryPersonChoice(person),
      FirstName: person.FirstName,
      LastName: person.LastName,
    }));
  } catch (error) {
    throw readError(error);
  }
}

export async function getSupplierOptions(): Promise<
  (PersonChoice & { licenseNumber: string | null })[]
> {
  try {
    await requireSession();
    const suppliers = await prisma.tbl_Suppliers.findMany({
      select: {
        ID: true,
        LicenseNumber: true,
        ...supplierIdentitySelect,
        Tbl_People_Companies: { select: { ...registryChoiceSelect } },
      },
      orderBy: { ID: "desc" },
    });
    return suppliers.map((supplier) => {
      const identity = serializeSupplier(supplier);
      return {
        id: supplier.ID,
        label: supplierName(identity),
        legal: identity.Legal,
        nationalCode: supplier.Tbl_People_Companies?.NationalCode ?? null,
        licenseNumber: supplier.LicenseNumber,
      };
    });
  } catch (error) {
    throw readError(error);
  }
}
