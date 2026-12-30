"use client";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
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
import { formatPersianDate, pickerDateToISO } from "@/shared/dates/calendar";
import type { ActionMessage } from "@/shared/contracts/action-result";
import ProductionOrderSelect from "@/features/orders/components/ProductionOrderSelect";
import type { ProductionOrderOption } from "@/features/orders/types/options";
import PersonSelect from "@/features/people/components/PersonSelect";
import type { PersonChoice } from "@/features/people/types/options";
import {
  phaseDetails,
  type BlockedTray,
  type TrayPhase,
} from "../domain/phase";
import { getPhaseDateLimits } from "../actions";
import { dateIssue, dateLimits, type DateLimits } from "../domain/timeline";
import type { PhaseRow, TrayPhaseActions } from "../types";
import type { BulkInput, EditInput } from "../domain/operation";
import TrayPicker, { TrayCard } from "./TrayPicker";

type MapDays = NonNullable<ComponentProps<typeof DatePicker>["mapDays"]>;
const calendarBounds =
  (min?: string | null, max?: string | null): MapDays =>
  ({ date }) => {
    const day = pickerDateToISO(date);
    if (day && ((min && day < min) || (max && day > max)))
      return { disabled: true, "aria-disabled": true };
  };
const emptyLimits = dateLimits("germination");

type Draft = {
  orderId?: number;
  kind?: "entry" | "exit";
  roomId?: number;
  technicianId?: number | null;
  input?: string | null;
  exitDate?: string | null;
  output?: string | null;
};
type Reply = Awaited<ReturnType<TrayPhaseActions["save"]>>;
type Run = (token?: string) => Promise<Reply>;
type Pending = Extract<Reply, { status: "confirm" }> & { run: Run };

export default function TrayPhaseFormModal({
  open,
  phase,
  actions,
  technicians,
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
  phase: TrayPhase;
  actions: TrayPhaseActions;
  technicians: PersonChoice[];
  row: PhaseRow | null;
  orders: ProductionOrderOption[];
  loadingOptions: boolean;
  optionsError: string;
  rooms: { label: string; value: number }[];
  onClose: () => void;
  afterClose: () => void;
  refresh: RefreshFormList;
}) {
  const { title, location } = phaseDetails(phase);
  const hasRoom = phase === "healing";
  const [form] = Form.useForm<Draft>();
  const kind = Form.useWatch("kind", form) ?? "entry";
  const orderId = Form.useWatch("orderId", form);
  const input = Form.useWatch("input", form);
  const output = Form.useWatch("output", form);
  const exitDate = Form.useWatch("exitDate", form);
  const [selection, setSelection] = useState<number[]>([]);
  const requestKey = useMemo(
    () =>
      !row && orderId && selection.length
        ? JSON.stringify([orderId, kind, selection])
        : "",
    [row, orderId, kind, selection],
  );
  const [selectionLimits, setSelectionLimits] = useState<{
    key: string;
    result: Awaited<ReturnType<typeof getPhaseDateLimits>>;
  } | null>(null);
  const [editLimits, setEditLimits] = useState<DateLimits | null>(null);
  useEffect(() => {
    if (!requestKey || !orderId) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const result = await getPhaseDateLimits({
          phase,
          orderId,
          kind,
          assignmentIds: selection,
        });
        if (active) setSelectionLimits({ key: requestKey, result });
      } catch {
        if (active)
          setSelectionLimits({
            key: requestKey,
            result: {
              status: "error",
              message: "دریافت محدودهٔ تاریخ سینی‌ها انجام نشد.",
            },
          });
      }
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [requestKey, orderId, phase, kind, selection]);
  const selectedLimits =
    selectionLimits?.key === requestKey ? selectionLimits.result : null;
  const limitsPending = !!requestKey && !selectedLimits;
  const limitsError =
    selectedLimits?.status === "error" ? selectedLimits.message : "";
  const limits = row
    ? (editLimits ?? row.limits)
    : selectedLimits?.status === "ok"
      ? selectedLimits.limits
      : emptyLimits;
  const [rejectedTrays, setRejectedTrays] = useState<BlockedTray[]>([]);
  useEffect(() => {
    if (
      selectedLimits?.status !== "error" ||
      !("blockedTrays" in selectedLimits) ||
      !selectedLimits.blockedTrays?.length
    )
      return;
    const blocked = new Set(
      selectedLimits.blockedTrays.map(({ assignmentId }) => assignmentId),
    );
    setRejectedTrays(selectedLimits.blockedTrays);
    setSelection((ids) => ids.filter((id) => !blocked.has(id)));
    setMessage({ status: "error", message: selectedLimits.message });
  }, [selectedLimits]);
  const editBlockedBy = row ? (rejectedTrays[0]?.phases ?? row.blockedBy) : [];
  const editBlocked = editBlockedBy.length > 0;
  const [message, setMessage] = useState<ActionMessage | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const inFlight = useRef(false);
  const savedForm = useSavedForm();
  const operation = row ? "edit" : kind;
  const outputLocked = !!row && (row.outputLocked || !!limits.latest);
  const lowerBound =
    operation === "exit" ? limits.earliestExit : limits.earliestEntry?.date;
  const groupMessage =
    "تاریخ انتخاب‌شده برای همهٔ سینی‌های انتخابی معتبر نیست.";
  const hasNoCommonDate = !!(
    lowerBound &&
    limits.latest &&
    lowerBound > limits.latest.date
  );
  const dateFeedback = (entry: string | null, exit: string | null) => {
    if (row && outputLocked && exit !== row.output)
      return "پس از ثبت ورود به مرحلهٔ بعدی، تغییر تاریخ خروج این مرحله مجاز نیست. فرم را دوباره باز کنید.";
    const issue = dateIssue(limits, entry, exit, operation);
    return selection.length > 1 && (issue || hasNoCommonDate)
      ? groupMessage
      : issue;
  };
  const dateError =
    !limitsPending && !limitsError && (!row || !editBlocked)
      ? dateFeedback(
          operation === "exit" ? null : (input ?? null),
          (operation === "exit" ? exitDate : output) ?? null,
        )
      : null;
  const maxEntry =
    output && (!limits.latest || output < limits.latest.date)
      ? output
      : limits.latest?.date;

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
        if (result.blockedTrays?.length) {
          const blocked = new Set(
            result.blockedTrays.map(({ assignmentId }) => assignmentId),
          );
          setRejectedTrays(result.blockedTrays);
          setSelection((current) => current.filter((id) => !blocked.has(id)));
          if (row) void refresh();
          setMessage(result);
          return;
        }
        if (result.dateLimits) {
          if (row) setEditLimits(result.dateLimits);
          else
            setSelectionLimits({
              key: requestKey,
              result: { status: "ok", limits: result.dateLimits },
            });
        }
        const technicianError =
          "fieldErrors" in result
            ? result.fieldErrors?.technicianId?.[0]
            : undefined;
        if (technicianError)
          form.setFields([{ name: "technicianId", errors: [technicianError] }]);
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
    if (
      pending ||
      selecting ||
      loadingOptions ||
      optionsError ||
      editBlocked ||
      limitsPending ||
      limitsError
    )
      return;
    const issue = dateFeedback(
      operation === "exit" ? null : (draft.input ?? null),
      (operation === "exit" ? draft.exitDate : draft.output) ?? null,
    );
    if (issue) {
      setMessage({ status: "error", message: issue });
      return;
    }
    const roomId = hasRoom ? (draft.roomId ?? null) : null;
    if (row && (!hasRoom || roomId) && draft.input && draft.technicianId) {
      const input: EditInput = {
        id: row.id,
        roomId,
        technicianId: draft.technicianId,
        input: draft.input,
        output: draft.output ?? null,
        expected: {
          roomId: row.roomId,
          technicianId: row.technicianId,
          input: row.input,
          output: row.output,
        },
      };
      return execute((token) => actions.edit(input, token));
    }
    if (!row && draft.orderId && selection.length) {
      const common = { orderId: draft.orderId, assignmentIds: selection };
      const input: BulkInput | null =
        kind === "entry"
          ? (!hasRoom || roomId) && draft.input && draft.technicianId
            ? {
                ...common,
                kind,
                roomId,
                technicianId: draft.technicianId,
                date: draft.input,
                output: null,
              }
            : null
          : draft.exitDate
            ? { ...common, kind, date: draft.exitDate }
            : null;
      if (input) return execute((token) => actions.save(input, token));
    }
    setMessage({
      status: "error",
      message: "اطلاعات عملیات یا سینی‌های انتخاب‌شده کامل نیست.",
    });
  }
  const editing = !!row;
  const wideBeforeThirdColumn =
    "@min-[34rem]/record-form:col-span-full @min-[43rem]/record-form:col-span-1";
  const required = [{ required: true, message: "تکمیل این فیلد الزامی است." }];
  const roomAndDates = (
    <>
      {(row || kind === "entry") && (
        <>
          {hasRoom && (
            <FormItem
              name="roomId"
              label="اتاق ریکاوری"
              rules={required}
              className={editing ? undefined : wideBeforeThirdColumn}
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
          )}
          <FormItem
            name="technicianId"
            label="تکنسین"
            className={editing && !hasRoom ? wideBeforeThirdColumn : undefined}
            rules={[
              ...required,
              {
                validator: (_, id) =>
                  id == null ||
                  technicians.some(({ id: personId }) => personId === id)
                    ? Promise.resolve()
                    : Promise.reject(
                        new Error("یک شخص حقیقی معتبر انتخاب کنید."),
                      ),
              },
            ]}
          >
            <PersonSelect people={technicians} allowClear />
          </FormItem>
          <FormItem name="input" label="تاریخ ورود" rules={required}>
            <DatePicker
              placeholder="تاریخ ورود"
              mapDays={calendarBounds(limits.earliestEntry?.date, maxEntry)}
            />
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
          className="record-form-wide"
        >
          <DatePicker
            placeholder="تاریخ خروج"
            mapDays={calendarBounds(limits.earliestExit, limits.latest?.date)}
          />
        </FormItem>
      )}
      {row && (
        <FormItem
          key="output"
          name="output"
          preserve={false}
          label="تاریخ خروج (اختیاری)"
          extra={
            outputLocked ? (
              "پس از ورود به مرحلهٔ بعدی، تغییر تاریخ خروج مجاز نیست."
            ) : !output && row.output ? (
              "تاریخ خروج قبلی پس از تأیید پاک می‌شود."
            ) : output && !editBlocked ? (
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
          <DatePicker
            placeholder="اختیاری"
            disabled={outputLocked}
            mapDays={calendarBounds(input, limits.latest?.date)}
          />
        </FormItem>
      )}
    </>
  );
  return (
    <>
      <FormModal
        open={open}
        heading={editing ? "ویرایش سابقهٔ سینی" : `ثبت ${title}`}
        description={
          row
            ? hasRoom
              ? "ویرایش اتاق، تکنسین و تاریخ‌های سینی"
              : "ویرایش تکنسین و تاریخ‌های سینی"
            : `ثبت ورود و خروج سینی‌ها در ${location}`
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
                  technicianId: row.technicianId,
                  input: row.input,
                  output: row.output,
                }
              : { kind: "entry" }
          }
          disabled={
            busy || selecting || !!pending || !!savedForm.saved || editBlocked
          }
          onValuesChange={(changes: Partial<Draft>) => {
            if (
              Object.hasOwn(changes, "orderId") ||
              Object.hasOwn(changes, "kind")
            ) {
              setSelection([]);
              setRejectedTrays([]);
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
                    {limitsPending
                      ? "در حال بررسی محدودهٔ تاریخ…"
                      : selection.length
                        ? `${kind === "exit" ? "خروج" : "ورود"} ${toPersianDigits(selection.length)} سینی`
                        : "سینی‌های موردنظر را انتخاب کنید."}
                  </p>
                ) : null
              }
              message={
                optionsError
                  ? { status: "error", message: optionsError }
                  : (message ??
                    (limitsError || dateError
                      ? {
                          status: "error",
                          message: limitsError || dateError || "",
                        }
                      : null))
              }
              onCancel={onClose}
              loading={busy}
              editing={editing}
              submitDisabled={
                loadingOptions ||
                !!optionsError ||
                !!pending ||
                limitsPending ||
                !!limitsError ||
                !!dateError ||
                selecting ||
                editBlocked ||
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
              <TrayCard
                tray={{ ...row, blockedBy: editBlockedBy }}
                phase={phase}
              />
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

          {row && <FormGrid columns={hasRoom ? 2 : 3}>{roomAndDates}</FormGrid>}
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
            hasRoom &&
            !rooms.length &&
            kind === "entry" && (
              <p role="alert">
                ابتدا یک اتاق ریکاوری در اطلاعات پایه ثبت کنید.
              </p>
            )}
          {!row && orderId && (
            <TrayPicker
              key={`${orderId}:${kind}`}
              phase={phase}
              listTrays={actions.trays}
              selectTrays={actions.select}
              kind={kind}
              orderId={orderId}
              selected={selection}
              rejectedTrays={rejectedTrays}
              setSelected={setSelection}
              onBusyChange={setSelecting}
              disabled={busy || !!pending || !!savedForm.saved}
            >
              {roomAndDates}
            </TrayPicker>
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
