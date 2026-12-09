"use server";
import { readError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";

import { prisma } from "@/server/db/prisma";
import { loadRegistryOptions, naturalNameOptions } from "./registry";
import type { PersonOption } from "../types/options";
import { z } from "zod";
import { peopleReadDTO, personReadSelection } from "./read-dto";
import { PersonActionResponse, PersonPostResponse } from "../types";

export async function getPeople(): Promise<PersonActionResponse> {
  try {
    await requireSession();
    const people = await prisma.tbl_People_Companies.findMany({
      select: personReadSelection,
      orderBy: { ID: "desc" },
    });

    const peopleParsed = z.array(peopleReadDTO).parse(people);

    return {
      status: "ok",
      message: "اشخاص با موفقیت دریافت شدند",
      dta: peopleParsed,
    };
  } catch (error) {
    throw readError(error);
  }
}

export async function getPersonsPosts(): Promise<PersonPostResponse> {
  try {
    await requireSession();
    const posts = await prisma.tbl_PeoplePosts.findMany({
      select: { ID: true, PostName: true, PostNumber: true },
    });

    if (!posts) {
      return {
        status: "error",
        message: "جدول اشخاص خالی میباشد",
      };
    }

    return {
      status: "ok",
      message: "سمت ها با موفقیت دریافت شد",
      dta: posts,
    };
  } catch (error) {
    throw readError(error);
  }
}

export async function getLastPersonCode(): Promise<string> {
  try {
    await requireSession();
    const lastPerson = await prisma.tbl_People_Companies.findFirst({
      orderBy: { ID: "desc" },
      select: { PersonCode: true },
    });

    if (!lastPerson) {
      return "0";
    }

    return lastPerson.PersonCode || "0";
  } catch (error) {
    throw readError(error);
  }
}

export async function getGreenhouseOwnerOptions(): Promise<PersonOption[]> {
  try {
    await requireSession();
    return await loadRegistryOptions(prisma, "both");
  } catch (error) {
    throw readError(error);
  }
}

export async function getOrderPersonOptions(): Promise<{
  customers: PersonOption[];
  managers: PersonOption[];
}> {
  try {
    await requireSession();
    const people = await loadRegistryOptions(prisma, "both");
    return {
      customers: people,
      managers: people.filter((person) => person.legal === false),
    };
  } catch (error) {
    throw readError(error);
  }
}

export async function getNaturalPersonNameOptions() {
  try {
    await requireSession();
    return await naturalNameOptions(prisma);
  } catch (error) {
    throw readError(error);
  }
}
