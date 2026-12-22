"use client";
import { useRef, useState } from "react";
import {
  DatePicker,
  Form,
  FormActions,
  FormGrid,
  FormItem,
  Radio,
  Select,
} from "@/shared/components/FormControls";
import FormModal from "@/shared/components/FormModal";
import FormModalHeader from "@/shared/components/FormModalHeader";
import ResponsiveModal from "@/shared/components/ResponsiveModal";
import GreenhouseButton from "@/shared/components/GreenhouseButton";
import useSavedForm from "@/shared/forms/useSavedForm";
import type { RefreshFormList } from "@/shared/forms/submit";
import { toPersianDigits } from "@/shared/utils/digits";
import { formatPersianDate } from "@/shared/dates/calendar";
import type { ActionMessage } from "@/shared/contracts/action-result";
import ProductionOrderSelect from "@/features/orders/components/ProductionOrderSelect";
import type { ProductionOrderOption } from "@/features/orders/types/options";
import { editHealing, saveHealingBatch } from "../actions";
import type { BulkInput, EditInput, History } from "../domain/operation";
import HealingTrayPicker, { TrayCard } from "./HealingTrayPicker";

type Draft = {
  orderId?: number;
  kind?: "entry" | "exit";
  roomId?: number;
  input?: string | null;
  exitDate?: string | null;
  output?: string | null;
};
type RecordRow = History & {
  order: string | null;
  number: number | null;
  code: string | null;
  room: string | null;
  state: import("../domain/operation").Status;
};
type Reply = Awaited<ReturnType<typeof saveHealingBatch>>;
type Run = (token?: string) => Promise<Reply>;
type Pending = Extract<Reply, { status: "confirm" }> & { run: Run };

export default function HealingFormModal({
  open,
  row,
  orders,
  loadingOptions,
  optionsError,
  rooms,
  onClose,
  afterClose,
  refresh,
}: {
  open: boolean;
  row: RecordRow | null;
  orders: ProductionOrderOption[];
  loadingOptions: boolean;
  optionsError: string;
  rooms: { label: string; value: number }[];
  onClose: () => void;
  afterClose: () => void;
  refresh: RefreshFormList;
}) {
  const [form] = Form.useForm<Draft>();
  const kind = Form.useWatch("kind", form) ?? "entry";
  const orderId = Form.useWatch("orderId", form);
  const output = Form.useWatch("output", form);
  const [selection, setSelection] = useState<number[]>([]);
  const [message, setMessage] = useState<ActionMessage | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const inFlight = useRef(false);
  const savedForm = useSavedForm();

  async function execute(run: Run, token?: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const result = await run(token);
      if (result.status === "confirm") {
        setPending({ ...result, run });
        return;
      }
      setPending(null);
      if (result.status === "error") {
        setMessage(result);
        return;
      }
      await savedForm.complete(result.message, refresh, onClose);
    } catch {
      setPending(null);
      setMessage({
        status: "error",
        message: "ذخیره انجام نشد. دوباره تلاش کنید.",
      });
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  function submit(draft: Draft) {
    if (pending || selecting || loadingOptions || optionsError) return;
    if (row && draft.roomId && draft.input) {
      const input: EditInput = {
        id: row.id,
        roomId: draft.roomId,
        input: draft.input,
        output: draft.output ?? null,
        expected: { roomId: row.roomId, input: row.input, output: row.output },
      };
      return execute((token) => editHealing(input, token));
    }
    if (!row && draft.orderId && selection.length) {
      const common = { orderId: draft.orderId, assignmentIds: selection };
      const input: BulkInput | null =
        kind === "entry"
          ? draft.roomId && draft.input
            ? {
                ...common,
                kind,
                roomId: draft.roomId,
                date: draft.input,
                output: null,
              }
            : null
          : draft.exitDate
            ? { ...common, kind, date: draft.exitDate }
            : null;
      if (input) return execute((token) => saveHealingBatch(input, token));
    }
    setMessage({
      status: "error",
      message: "اطلاعات عملیات یا سینی‌های انتخاب‌شده کامل نیست.",
    });
  }
  const editing = !!row;
  const required = [{ required: true, message: "تکمیل این فیلد الزامی است." }];
  const roomAndDates = (
    <>
      {(row || kind === "entry") && (
        <>
          <FormItem
            name="roomId"
            label="اتاق ریکاوری"
            rules={required}
            className={editing ? undefined : "max-sm:col-span-full"}
          >
            <Select
              placeholder="انتخاب اتاق"
              loading={loadingOptions}
              showSearch
              optionFilterProp="label"
              options={rooms}
              notFoundContent="اتاقی پیدا نشد"
            />
          </FormItem>
          <FormItem name="input" label="تاریخ ورود" rules={required}>
            <DatePicker placeholder="تاریخ ورود" />
          </FormItem>
        </>
      )}
      {!editing && kind === "exit" && (
        <FormItem
          key="exitDate"
          name="exitDate"
          label="تاریخ خروج"
          preserve={false}
          rules={required}
        >
          <DatePicker placeholder="تاریخ خروج" />
        </FormItem>
      )}
      {row && (
        <FormItem
          key="output"
          name="output"
          preserve={false}
          label="تاریخ خروج (اختیاری)"
          dependencies={["input"]}
          rules={[
            ({ getFieldValue }) => ({
              validator(_, date) {
                return date &&
                  getFieldValue("input") &&
                  date < getFieldValue("input")
                  ? Promise.reject(
                      new Error("تاریخ خروج نمی‌تواند پیش از ورود باشد."),
                    )
                  : Promise.resolve();
              },
            }),
          ]}
          tooltip={
            !output && row.output
              ? "در ثبت مجدد، تاریخ خروج قبلی پس از تأیید پاک می‌شود."
              : undefined
          }
          extra={
            output ? (
              <button
                className="text-xs underline"
                type="button"
                onClick={() =>
                  form.setFields([{ name: "output", value: null, errors: [] }])
                }
              >
                پاک کردن تاریخ خروج
              </button>
            ) : undefined
          }
        >
          <DatePicker placeholder="اختیاری" />
        </FormItem>
      )}
    </>
  );
  return (
    <>
      <FormModal
        open={open}
        heading={editing ? "ویرایش سابقهٔ سینی" : "ثبت گیرایی و سازگاری"}
        description={
          row
            ? "ویرایش اتاق و تاریخ‌های سینی انتخاب‌شده"
            : "ثبت ورود و خروج سینی‌ها به اتاق ریکاوری"
        }
        editing={editing}
        width={900}
        savedForm={savedForm}
        busy={busy || !!pending}
        onClose={onClose}
        afterOpenChange={(visible) => {
          if (!visible) afterClose();
        }}
      >
        <Form<Draft>
          form={form}
          layout="vertical"
          fieldsClassName="grid gap-3"
          initialValues={
            row
              ? {
                  roomId: row.roomId ?? undefined,
                  input: row.input,
                  output: row.output,
                }
              : { kind: "entry" }
          }
          disabled={busy || selecting || !!pending || !!savedForm.saved}
          onValuesChange={(changes: Partial<Draft>) => {
            if (
              Object.hasOwn(changes, "orderId") ||
              Object.hasOwn(changes, "kind")
            ) {
              setSelection([]);
              setSelecting(false);
            }

            setMessage(null);
          }}
          onFinish={submit}
          actions={
            <FormActions
              statusContent={
                !row && orderId ? (
                  <p className="text-xs font-medium" role="status">
                    {selection.length
                      ? `${kind === "exit" ? "خروج" : "ورود"} ${toPersianDigits(selection.length)} سینی`
                      : "سینی‌های موردنظر را انتخاب کنید."}
                  </p>
                ) : null
              }
              message={
                optionsError
                  ? { status: "error", message: optionsError }
                  : message
              }
              onCancel={onClose}
              loading={busy}
              editing={editing}
              submitDisabled={
                loadingOptions ||
                !!optionsError ||
                !!pending ||
                selecting ||
                (!row && !selection.length)
              }
            />
          }
        >
          {row && (
            <div className="grid min-w-0 gap-2 sm:grid-cols-2">
              <dl className="record-detail-section grid content-center gap-1 rounded-xl border p-3">
                <dt className="record-detail-label text-xs">کد سفارش</dt>
                <dd className="text-sm font-bold">
                  <bdi dir="ltr">{row.order ?? "—"}</bdi>
                </dd>
              </dl>
              <TrayCard tray={row} />
            </div>
          )}
          {!row && (
            <FormGrid>
              <FormItem name="orderId" label="کد سفارش" rules={required}>
                <ProductionOrderSelect
                  orders={orders}
                  loading={loadingOptions}
                  disabled={
                    loadingOptions ||
                    !!optionsError ||
                    busy ||
                    selecting ||
                    !!pending ||
                    !!savedForm.saved
                  }
                  allowClear
                />
              </FormItem>
              <FormItem
                name="kind"
                label="نوع عملیات"
                rules={required}
                extra={
                  selection.length
                    ? "تغییر نوع عملیات، انتخاب سینی‌ها را پاک می‌کند."
                    : undefined
                }
              >
                <Radio.Group
                  optionType="button"
                  buttonStyle="solid"
                  options={[
                    { label: "ثبت ورود", value: "entry" },
                    { label: "ثبت خروج", value: "exit" },
                  ]}
                />
              </FormItem>
            </FormGrid>
          )}

          {row && <FormGrid columns={3}>{roomAndDates}</FormGrid>}
          {!row && !orderId && !loadingOptions && !optionsError && (
            <p
              className="record-detail-section rounded-xl border p-4 text-sm"
              role="status"
            >
              {orders.length
                ? "برای نمایش سینی‌های دارای تگ RFID، سفارش را انتخاب کنید."
                : "سفارشی برای انتخاب وجود ندارد."}
            </p>
          )}
          {(row || orderId) &&
            !loadingOptions &&
            !optionsError &&
            !rooms.length &&
            kind === "entry" && (
              <p role="alert">
                ابتدا یک اتاق ریکاوری در اطلاعات پایه ثبت کنید.
              </p>
            )}
          {!row && orderId && (
            <HealingTrayPicker
              key={orderId}
              kind={kind}
              orderId={orderId}
              selected={selection}
              setSelected={setSelection}
              onBusyChange={setSelecting}
              disabled={busy || !!pending || !!savedForm.saved}
            >
              {roomAndDates}
            </HealingTrayPicker>
          )}
        </Form>
      </FormModal>
      <ResponsiveModal
        open={!!pending}
        centered
        width={480}
        footer={null}
        closable={false}
        maskClosable={!busy}
        onCancel={() => {
          if (!busy) setPending(null);
        }}
        styles={{ content: { padding: 0 } }}
      >
        <FormModalHeader
          heading="تأیید تغییرات"
          editing
          busy={busy}
          onClose={() => setPending(null)}
        />
        <div className="space-y-3 p-4 sm:p-5">
          <p>{pending?.message}</p>
          {pending?.summary && (
            <div className="space-y-1 text-sm text-(--ui-muted-text)">
              <p>
                {toPersianDigits(pending.summary.selected)} انتخاب‌شده ·{" "}
                {toPersianDigits(pending.summary.create)} جدید ·{" "}
                {toPersianDigits(pending.summary.update)} ویرایش ·{" "}
                {toPersianDigits(pending.summary.same)} بدون تغییر
              </p>
              {pending.summary.input && (
                <p>ورود: {formatPersianDate(pending.summary.input)}</p>
              )}
              {pending.summary.output && (
                <p>خروج: {formatPersianDate(pending.summary.output)}</p>
              )}
              {pending.summary.clearedOutput > 0 && (
                <p>
                  تاریخ خروج {toPersianDigits(pending.summary.clearedOutput)}{" "}
                  سینی پاک می‌شود.
                </p>
              )}
              {!!pending.summary.rooms.length && (
                <p>اتاق‌های ریکاوری: {pending.summary.rooms.join("، ")}</p>
              )}
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <GreenhouseButton
              text="انصراف"
              variant="secondary"
              disabled={busy}
              onClick={() => setPending(null)}
            />
            <GreenhouseButton
              text="تأیید و ذخیره"
              loading={busy}
              disabled={busy}
              onClick={() => {
                if (pending) void execute(pending.run, pending.token);
              }}
            />
          </div>
        </div>
      </ResponsiveModal>
    </>
  );
}
