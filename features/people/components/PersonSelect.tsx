"use client";

import { Select } from "@/shared/components/FormControls";
import type { SelectProps } from "antd";
import { useMemo, type ComponentRef, type Ref } from "react";
import { matchesPersonOption, personOptionLabel } from "../domain/options";
import type { PersonChoice } from "../types/options";

type Option = { value: number; label: string };
type PersonSelectProps = Omit<
  SelectProps<number, Option>,
  "options" | "showSearch" | "filterOption" | "optionFilterProp"
> & {
  people: PersonChoice[];
  ref?: Ref<ComponentRef<typeof Select>>;
};

export default function PersonSelect({
  people,
  placeholder = "جست‌وجوی نام، کد ملی یا شناسهٔ ملی",
  ...props
}: PersonSelectProps) {
  const options = useMemo(
    () =>
      people.map((person) => ({
        value: person.id,
        label: personOptionLabel(person),
      })),
    [people],
  );

  return (
    <Select
      {...props}
      placeholder={placeholder}
      showSearch
      options={options}
      filterOption={(search, option) =>
        option != null && matchesPersonOption(search, option.label)
      }
    />
  );
}
