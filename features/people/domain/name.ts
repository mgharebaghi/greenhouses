export type PersonName = {
  Legal: boolean | null;
  CompanyName: string | null;
  FirstName: string | null;
  LastName: string | null;
};

export function naturalPersonName(
  person: Pick<PersonName, "FirstName" | "LastName">,
) {
  return [person.FirstName?.trim(), person.LastName?.trim()]
    .filter(Boolean)
    .join(" ");
}

export function personDisplayName(person: PersonName | null | undefined) {
  if (!person) return "";
  return person.Legal === true
    ? (person.CompanyName?.trim() ?? "")
    : naturalPersonName(person);
}
