"use client";

import PersonSelect from "@/features/people/components/PersonSelect";
import type { PersonChoice } from "@/features/people/types/options";
import {
  Form,
  FormActions,
  FormGrid,
  FormItem,
  Input,
} from "@/shared/components/FormControls";
import Modal from "@/shared/components/FormModal";
import type { ActionMessage } from "@/shared/contracts/action-result";
import { applyFieldErrors } from "@/shared/forms/field-errors";
import { loadFormOptions } from "@/shared/forms/load-options";
import { submitForm } from "@/shared/forms/submit";
import useSavedForm from "@/shared/forms/useSavedForm";
import { toPersianDigits } from "@/shared/utils/digits";
import { optionalCount } from "@/shared/validation/input";
import { AutoComplete } from "antd";
import { useEffect, useState } from "react";
import {
  createTrayType,
  getTrayProducerOptions,
  updateTrayType,
} from "../actions";
import { trayTypeFields } from "../domain/fields";
import {
  TRAY_MATERIAL_MAX,
  TRAY_TYPE_NAME_MAX,
  type TrayTypeInput,
} from "../schema";
import type { TrayTypeRecord } from "../types/record";
import {
  normalizeTraySearch,
  parseTrayInteger,
  type TrayTypeSuggestions,
} from "../domain/options";

type TrayTypeFormValues = Omit<
  TrayTypeInput,
  "TrayHoleNumber" | "TrayHoleVolume"
> & {
  TrayHoleNumber?: string;
  TrayHoleVolume?: string;
};

function numericFieldValue(value: number | null) {
  return value == null ? undefined : toPersianDigits(value);
}

const integerRule = {
  validator: async (_: unknown, value?: string | null) => {
    if (!optionalCount.safeParse(parseTrayInteger(value)).success) {
      throw new Error("عدد صحیح بین صفر و ۲٬۱۴۷٬۴۸۳٬۶۴۷ وارد کنید.");
    }
  },
};

function filterSuggestions(query: string, option?: { value: string }) {
  return (
    !!option &&
    normalizeTraySearch(option.value).includes(normalizeTraySearch(query))
  );
}

export default function TrayTypeFormModal({
  record,
  open,
  afterClose,
  suggestions,
  onClose,
  refresh,
  setTableLoading,
}: {
  record: TrayTypeRecord | null;
  open: boolean;
  afterClose: () => void;
  suggestions: TrayTypeSuggestions;
  onClose: () => void;
  refresh: () => Promise<void>;
  setTableLoading: (loading: boolean) => void;
}) {
  const [form] = Form.useForm<TrayTypeFormValues>();
  const savedForm = useSavedForm();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<ActionMessage | null>(null);
  const [people, setPeople] = useState<PersonChoice[]>([]);
  const [loadingPeople, setLoadingPeople] = useState(true);
  const [peopleReady, setPeopleReady] = useState(false);

  useEffect(
    () =>
      loadFormOptions(
        async (isCurrent) => {
          const options = await getTrayProducerOptions();
          if (!isCurrent()) return;
          setPeople(options);
          setPeopleReady(true);
        },
        setFeedback,
        () => setLoadingPeople(false),
      ),
    [],
  );

  async function handleSubmit(values: TrayTypeFormValues) {
    if (busy || savedForm.saved || !peopleReady) return;
    setBusy(true);
    setFeedback(null);
    await submitForm(
      async () => {
        const data: TrayTypeInput = {
          ...values,
          TrayHoleNumber: parseTrayInteger(values.TrayHoleNumber),
          TrayHoleVolume: parseTrayInteger(values.TrayHoleVolume),
        };
        const result = record
          ? await updateTrayType({ id: record.ID, data })
          : await createTrayType(data);
        applyFieldErrors(form, result);
        if (result.status === "error") {
          setFeedback(result);
          return;
        }
        await savedForm.complete(
          result.message,
          refresh,
          onClose,
          setTableLoading,
        );
      },
      setFeedback,
      () => setBusy(false),
    );
  }

  const [name, material, holes, volume, producer] = trayTypeFields;

  return (
    <Modal
      open={open}
      afterClose={afterClose}
      onClose={onClose}
      busy={busy}
      savedForm={savedForm}
      heading={record ? "ویرایش نوع سینی" : "افزودن نوع سینی"}
      description="مشخصات نوع سینی را وارد کنید."
      editing={!!record}
    >
      <Form<TrayTypeFormValues>
        form={form}
        initialValues={
          record
            ? {
                TrayTypeName: record.TrayTypeName ?? undefined,
                TrayMaterial: record.TrayMaterial ?? undefined,
                TrayHoleNumber: numericFieldValue(record.TrayHoleNumber),
                TrayHoleVolume: numericFieldValue(record.TrayHoleVolume),
                ProducerID: record.ProducerID,
              }
            : undefined
        }
        layout="vertical"
        onFinish={handleSubmit}
        onValuesChange={() => {
          if (peopleReady) setFeedback(null);
        }}
        actions={
          <FormActions
            message={feedback}
            onCancel={onClose}
            loading={busy}
            editing={!!record}
            submitDisabled={!peopleReady}
          />
        }
      >
        <FormGrid title="مشخصات سینی">
          <FormItem name={name.key} label={name.label}>
            <Input
              allowClear
              maxLength={TRAY_TYPE_NAME_MAX}
              placeholder="نام نوع سینی را بنویسید"
            />
          </FormItem>
          <FormItem name={material.key} label={material.label}>
            <AutoComplete<string, { value: string }>
              allowClear
              options={suggestions[material.key]}
              filterOption={filterSuggestions}
              placeholder="انتخاب کنید یا مقدار دلخواه بنویسید"
            >
              <Input maxLength={TRAY_MATERIAL_MAX} />
            </AutoComplete>
          </FormItem>
          {[holes, volume].map((field) => (
            <FormItem
              key={field.key}
              name={field.key}
              label={field.label}
              rules={[integerRule]}
            >
              <AutoComplete<string, { value: string }>
                allowClear
                options={suggestions[field.key]}
                filterOption={filterSuggestions}
                placeholder="انتخاب کنید یا عدد صحیح بنویسید"
              >
                <Input inputMode="numeric" />
              </AutoComplete>
            </FormItem>
          ))}
          <FormItem
            name="ProducerID"
            label={producer.label}
            className="record-form-wide"
          >
            <PersonSelect
              people={people}
              allowClear
              loading={loadingPeople}
              disabled={!peopleReady}
            />
          </FormItem>
        </FormGrid>
      </Form>
    </Modal>
  );
}
