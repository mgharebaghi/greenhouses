export type PersonChoice = {
  id: number;
  label: string;
  nationalCode: string | null;
  legal: boolean | null;
};

export type PersonOption = PersonChoice & {
  legacyId: number | null;
};
