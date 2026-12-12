"use client";

import {
  applyHookFormErrors,
  withoutBlankPathErrors,
} from "@/shared/forms/field-errors";

import {
  INVALID_FORM_MESSAGE,
  validationOptions,
} from "@/shared/validation/input";

import {
  FieldFeedback,
  Checkbox,
  DatePicker,
  FormActions,
  FormFields,
  FormGrid,
  FormLabel,
  InputNumber,
  Select,
} from "@/shared/components/FormControls";

import { submitForm, type RefreshFormList } from "@/shared/forms/submit";
import useSavedForm from "@/shared/forms/useSavedForm";
import {
  CELL_VOLUME_LABEL,
  CELL_VOLUME_UNIT,
  PURE_PERLITE,
  requiredTrayCount,
  trayCellOptions,
} from "@/shared/domain/planting";

import { publicOrderUrl } from "@/shared/config/public-urls";
import PersonSelect from "@/features/people/components/PersonSelect";
import ProductionOrderSelect from "@/features/orders/components/ProductionOrderSelect";

import Modal from "@/shared/components/FormModal";

import OrderCustomerIdentity from "@/shared/components/OrderCustomerIdentity";
import QRCodeCanvas from "@/shared/components/QRCodeCanvas";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState, type ComponentProps } from "react";
import { Controller, FormProvider, useForm } from "react-hook-form";
import { createGraftingOperation, updateGraftingOperation } from "../actions";
import { updateGraftingOperationSchema } from "../schema";
import { GraftingFormData, GraftingOperationWithDetails } from "../types";
import GraftingWorkers from "./GraftingWorkers";

interface Props {
  open: boolean;
  onCancel: () => void;
  refreshData: RefreshFormList;
  formData: GraftingFormData;
  initialData?: GraftingOperationWithDetails | null;
}

type GraftingFormValues = import("zod").input<
  typeof updateGraftingOperationSchema
>;

const resolveGrafting = withoutBlankPathErrors(
  zodResolver(updateGraftingOperationSchema, validationOptions, { raw: true }),
);
const resolveGraftingWithTechnician = withoutBlankPathErrors(
  zodResolver(
    updateGraftingOperationSchema.refine(
      (data) => data.TechnicianPersonID !== undefined,
      {
        path: ["TechnicianPersonID"],
        message: "یک شخص حقیقی به‌عنوان تکنسین پیوند انتخاب کنید.",
      },
    ),
    validationOptions,
    { raw: true },
  ),
);
const operationFields = [
  "OrderID",
  "ColdRoomExitDate",
  "GraftingDate",
  "CellPerTrayNumber",
  "CellHeight",
  "TrayMaterial",
  "PlantingBed",
  "PlantingBedRatio",
  "GraftingClamp",
  "GraftingStick",
  "TechnicianPersonID",
] as const;

const plantingBeds = ["مخلوط کوکوپیت و پرلیت", "پیت ماس", PURE_PERLITE];
const graftingClamps = [
  "سیلیکونی",
  "پلاستیکی U شکل",
  "پلاستیکی O شکل",
  "فلزی ساده",
  "فنری",
  "نایلونی",
  "کششی",
  "کلیپس",
];
const graftingSticks = ["بامبو", "پلاستیکی", "فلزی"];

function GraftingChoice({
  values,
  saved,
  ...props
}: ComponentProps<typeof Select<string>> & {
  values: string[];
  saved?: string | null;
}) {
  const [search, setSearch] = useState("");
  const choices = new Set(values);
  if (saved) choices.add(saved);
  if (props.value) choices.add(props.value);
  const typed = search.trim();
  if (typed) choices.add(typed);
  return (
    <Select<string>
      {...props}
      showSearch
      optionFilterProp="label"
      options={Array.from(choices, (value) => ({ label: value, value }))}
      searchValue={search}
      onSearch={setSearch}
      onOpenChange={(open) => {
        if (!open) setSearch("");
      }}
    />
  );
}

export default function GraftingFormModal({
  open,
  onCancel,
  refreshData,
  formData,
  initialData,
}: Props) {
  const savedForm = useSavedForm();
  const [loading, setLoading] = useState(false);
  const [messageState, setMessageState] = useState<{
    status: "ok" | "error";
    message: string;
  } | null>(null);
  const [step, setStep] = useState<1 | 2>(1); // Wizard Step State
  const [validationAttempted, setValidationAttempted] = useState(false);

  const isEdit = !!initialData;
  const legacyTechnicianId = initialData?.GraftingTechnicianID;
  const initialTechnicianId =
    legacyTechnicianId == null
      ? undefined
      : formData.technicians.find(
          (person) => person.legacyId === legacyTechnicianId,
        )?.id;
  const previousTechnician = initialData?.technician;
  const previousTechnicianName = [
    previousTechnician?.FirstName,
    previousTechnician?.LastName,
  ]
    .filter(Boolean)
    .join(" ");

  const methods = useForm<GraftingFormValues>({
    resolver:
      legacyTechnicianId == null
        ? resolveGraftingWithTechnician
        : resolveGrafting,
    mode: "onChange",
    defaultValues: {
      Workers: [],
      // No other defaults as requested
    },
  });

  const {
    control,
    handleSubmit,
    setValue,
    setError,
    watch,
    reset,
    trigger,
    formState: { errors },
  } = methods;

  // Reset when modal opens
  useEffect(() => {
    if (open) {
      setMessageState(null);
      setStep(1);
      setValidationAttempted(false);
      if (initialData) {
        // Populate for edit
        // We need to map initialData to form structure, especially Workers
        const workers = initialData.workers.flatMap((worker) => {
          const legacyId = worker.GraftWorkerID ?? worker.person?.ID;
          if (legacyId == null) return [];
          const registry = formData.workers.find(
            (person) => person.legacyId === legacyId,
          );
          return [{ PersonID: registry?.id ?? -legacyId }];
        });

        reset({
          OrderID: initialData.OrderID ?? undefined,
          ColdRoomExitDate: initialData.ColdRoomExitDate ?? undefined,
          GraftingDate: initialData.GraftingDate ?? undefined,
          CellPerTrayNumber: initialData.CellPerTrayNumber ?? undefined,
          CellHeight: initialData.CellHeight ?? undefined,
          TrayMaterial: initialData.TrayMaterial ?? undefined,
          PlantingBed: initialData.PlantingBed ?? undefined,
          PlantingBedRatio: initialData.PlantingBedRatio ?? undefined,
          GraftingClamp: initialData.GraftingClamp ?? undefined,
          GraftingStick: initialData.GraftingStick ?? undefined,
          TechnicianPersonID: initialTechnicianId,
          Workers: workers,
        });
      } else {
        reset({
          Workers: [],
        });
      }
    }
  }, [open, initialData, initialTechnicianId, formData.workers, reset]);

  // Auto-sync GraftingDate with ColdRoomExitDate if unset
  const coldRoomExitDate = watch("ColdRoomExitDate");
  const graftingDate = watch("GraftingDate");
  useEffect(() => {
    if (coldRoomExitDate && !graftingDate && !isEdit) {
      setValue("GraftingDate", coldRoomExitDate, {
        shouldValidate: validationAttempted,
      });
    }
  }, [coldRoomExitDate, graftingDate, setValue, isEdit, validationAttempted]);

  const selectedOrderId = watch("OrderID");
  const selectedOrder = formData.orders.find((o) => o.ID === selectedOrderId);
  const seedCount = selectedOrder?.plantedSeedCount ?? null;
  const cells = watch("CellPerTrayNumber");
  const trayCount = requiredTrayCount(seedCount, cells);
  const trayOptions = trayCellOptions(initialData?.CellPerTrayNumber);
  const orderCode = selectedOrder?.OrderCode ?? initialData?.order?.OrderCode;
  const customerName =
    selectedOrder?.customerName ?? initialData?.orderCustomerName;
  const orderQrContent = selectedOrderId ? publicOrderUrl(selectedOrderId) : "";

  const handleNext = async () => {
    setValidationAttempted(true);
    setMessageState(null);
    const step1Valid = await trigger(operationFields, { shouldFocus: true });
    if (step1Valid && !requiredTrayCount(seedCount, 1)) {
      setError("OrderID", {
        type: "manual",
        message: "برای این سفارش هنوز مقدار بذر کاشته‌شده ثبت نشده است.",
      });
      return;
    }

    if (step1Valid) {
      setStep(2);
    }
  };

  const handleBack = () => {
    setStep(1);
  };

  const onSubmit = async (data: GraftingFormValues) => {
    if (loading || savedForm.saved) return;
    await submitForm(
      async () => {
        setLoading(true);
        setMessageState(null);

        const id = initialData?.ID;
        const res = id
          ? await updateGraftingOperation(id, {
              ...data,
              TechnicianPersonID:
                data.TechnicianPersonID === initialTechnicianId
                  ? undefined
                  : data.TechnicianPersonID,
            })
          : await createGraftingOperation(data);

        applyHookFormErrors(setError, res);
        if (res.status === "ok") {
          await savedForm.complete(
            res.message || "عملیات با موفقیت انجام شد",
            refreshData,
            handleClose,
          );
        } else if (
          operationFields.some((name) => res.fieldErrors?.[name]?.[0])
        ) {
          setStep(1);
        } else if (
          !Object.entries(res.fieldErrors ?? {}).some(
            ([path, messages]) => path && messages[0],
          )
        ) {
          setMessageState({
            status: "error",
            message: res.message || "خطا در انجام عملیات",
          });
        }
      },
      (feedback) =>
        setMessageState({ status: "error", message: feedback.message }),
      () => setLoading(false),
    );
  };

  // Theme Configuration

  const handleClose = () => {
    setMessageState(null);
    onCancel();
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      busy={loading}
      savedForm={savedForm}
      heading={
        step === 1
          ? isEdit
            ? "ویرایش عملیات پیوند"
            : "ثبت عملیات پیوند"
          : "لیست پیوند‌زنان"
      }
      description={step === 1 ? "مرحله ۱: اطلاعات پایه" : "مرحله ۲: نیروی کار"}
      editing={isEdit}
    >
      <FormProvider {...methods}>
        <form
          onSubmit={(event) => {
            if (step === 1) {
              event.preventDefault();
              void handleNext();
            } else {
              void handleSubmit(onSubmit, (invalid) => {
                setMessageState(null);
                if (operationFields.some((name) => invalid[name])) setStep(1);
              })(event);
            }
          }}
        >
          <FormFields className="space-y-5">
            {/* STEP 1: Operation Details */}
            {step === 1 && (
              <div className="space-y-5 animate-in fade-in slide-in-from-right-4 duration-300">
                {/* Order Section */}
                <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl border-2 border-slate-100 dark:border-slate-700 shadow-sm">
                  <div className="flex flex-col-reverse md:flex-row gap-6 items-center">
                    <div className="flex-1 w-full">
                      <FormLabel className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2 block flex items-center gap-2">
                        کد سفارش <span className="text-rose-500">*</span>
                      </FormLabel>
                      <Controller
                        control={control}
                        name="OrderID"
                        render={({ field, fieldState }) => (
                          <>
                            <ProductionOrderSelect
                              {...field}
                              aria-label="کد سفارش"
                              status={fieldState.invalid ? "error" : ""}
                              orders={formData.orders}
                              disabled={isEdit}
                            />
                            <FieldFeedback
                              message={fieldState.error?.message}
                            />
                          </>
                        )}
                      />
                    </div>

                    {/* QR Code Display (Only if selected) */}
                    {selectedOrder && (
                      <div className="flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900 p-3 rounded-2xl shadow-inner min-w-[100px]">
                        <QRCodeCanvas value={orderQrContent} size={64} />
                      </div>
                    )}
                  </div>
                </div>

                {/* Dates Section */}
                <FormGrid title="زمان‌بندی پیوند">
                  {/* ... Dates (Same as before) ... */}
                  <div>
                    <FormLabel className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5 block">
                      تاریخ خروج از سردخانه{" "}
                      <span className="text-rose-500">*</span>
                    </FormLabel>
                    <Controller
                      control={control}
                      name="ColdRoomExitDate"
                      render={({ field, fieldState }) => (
                        <>
                          <DatePicker
                            {...field}
                            ref={field.ref}

                            placeholder="انتخاب تاریخ"
                          />
                          <FieldFeedback message={fieldState.error?.message} />
                        </>
                      )}
                    />
                  </div>
                  <div>
                    <FormLabel className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5 block">
                      تاریخ پیوند <span className="text-rose-500">*</span>
                    </FormLabel>
                    <Controller
                      control={control}
                      name="GraftingDate"
                      render={({ field, fieldState }) => (
                        <>
                          <DatePicker
                            {...field}
                            ref={field.ref}

                            placeholder="انتخاب تاریخ"
                          />
                          <FieldFeedback message={fieldState.error?.message} />
                        </>
                      )}
                    />
                  </div>
                </FormGrid>

                {/* Tray Info */}
                <FormGrid title="اطلاعات سینی کاشت">
                  <div>
                    <FormLabel className="text-xs font-medium text-slate-500 mb-1 block">
                      تعداد سینی
                    </FormLabel>
                    <output
                      aria-label="تعداد سینی محاسبه‌شده"
                      className="flex min-h-8 items-center rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-sm font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-100"
                    >
                      {trayCount == null
                        ? "—"
                        : trayCount.toLocaleString("fa-IR")}
                    </output>
                    <p className="mt-1 text-xs text-(--ui-muted-text)">
                      {seedCount == null
                        ? "بر اساس تعداد بذر ثبت‌شده در کاشت"
                        : `${seedCount.toLocaleString("fa-IR")} بذر کاشته‌شده ÷ حفرهٔ هر سینی، گرد به بالا`}
                    </p>
                  </div>
                  <div>
                    <FormLabel className="text-xs font-medium text-slate-500 mb-1 block">
                      تعداد حفره
                    </FormLabel>
                    <Controller
                      control={control}
                      name="CellPerTrayNumber"
                      render={({ field, fieldState }) => (
                        <>
                          <Select<number>
                            {...field}
                            aria-label="تعداد حفره در هر سینی"
                            placeholder="انتخاب تعداد حفره"
                            options={trayOptions}
                            className="w-full"
                            status={fieldState.invalid ? "error" : ""}
                          />
                          <FieldFeedback message={fieldState.error?.message} />
                        </>
                      )}
                    />
                  </div>
                  <div>
                    <FormLabel className="text-xs font-medium text-slate-500 mb-1 block">
                      {CELL_VOLUME_LABEL}
                    </FormLabel>
                    <Controller
                      control={control}
                      name="CellHeight"
                      render={({ field, fieldState }) => (
                        <>
                          <InputNumber
                            {...field}

                            suffix={CELL_VOLUME_UNIT}
                            status={fieldState.invalid ? "error" : ""}
                          />
                          <FieldFeedback message={fieldState.error?.message} />
                        </>
                      )}
                    />
                  </div>
                  <div>
                    <FormLabel className="text-xs font-medium text-slate-500 mb-2 block">
                      جنس سینی
                    </FormLabel>
                    <Controller
                      control={control}
                      name="TrayMaterial"
                      render={({ field, fieldState }) => (
                        <>
                          <div className="flex flex-wrap gap-x-4 gap-y-2 items-center">
                            <Checkbox
                              checked={field.value === "پلی استیرن"}
                              onChange={() => field.onChange("پلی استیرن")}
                            >
                              پلی استیرن
                            </Checkbox>
                            <Checkbox
                              checked={field.value === "پلی اتیلن"}
                              onChange={() => field.onChange("پلی اتیلن")}
                            >
                              پلی اتیلن
                            </Checkbox>
                          </div>
                          <FieldFeedback message={fieldState.error?.message} />
                        </>
                      )}
                    />
                  </div>
                </FormGrid>

                {/* Tools */}
                <FormGrid title="بستر، ابزار و تکنسین" columns={3}>
                  <div>
                    <FormLabel className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5 block">
                      بستر کشت
                    </FormLabel>
                    <Controller
                      control={control}
                      name="PlantingBed"
                      render={({ field, fieldState }) => (
                        <>
                          <GraftingChoice
                            {...field}
                            placeholder="انتخاب یا تایپ بستر کشت"
                            values={plantingBeds}
                            saved={initialData?.PlantingBed}
                            status={fieldState.invalid ? "error" : ""}
                          />
                          <FieldFeedback message={fieldState.error?.message} />
                        </>
                      )}
                    />
                  </div>
                  <div>
                    <FormLabel className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5 block">
                      نسبت مخلوط
                    </FormLabel>
                    <Controller
                      control={control}
                      name="PlantingBedRatio"
                      render={({ field, fieldState }) => (
                        <>
                          <InputNumber
                            {...field}

                            placeholder="مثلا 1/7"
                            status={fieldState.invalid ? "error" : ""}
                          />
                          <FieldFeedback message={fieldState.error?.message} />
                        </>
                      )}
                    />
                  </div>
                  <div>
                    <FormLabel className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5 block">
                      نوع گیره
                    </FormLabel>
                    <Controller
                      control={control}
                      name="GraftingClamp"
                      render={({ field, fieldState }) => (
                        <>
                          <GraftingChoice
                            {...field}
                            placeholder="انتخاب یا تایپ نوع گیره"
                            values={graftingClamps}
                            saved={initialData?.GraftingClamp}
                            status={fieldState.invalid ? "error" : ""}
                          />
                          <FieldFeedback message={fieldState.error?.message} />
                        </>
                      )}
                    />
                  </div>
                  <div>
                    <FormLabel className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5 block">
                      نوع قیم (Stick)
                    </FormLabel>
                    <Controller
                      control={control}
                      name="GraftingStick"
                      render={({ field, fieldState }) => (
                        <>
                          <GraftingChoice
                            {...field}
                            placeholder="انتخاب یا تایپ نوع قیم"
                            values={graftingSticks}
                            saved={initialData?.GraftingStick}
                            status={fieldState.invalid ? "error" : ""}
                          />
                          <FieldFeedback message={fieldState.error?.message} />
                        </>
                      )}
                    />
                  </div>
                  <div>
                    <FormLabel className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5 block">
                      نام تکنسین پیوند
                    </FormLabel>
                    <Controller
                      control={control}
                      name="TechnicianPersonID"
                      render={({ field, fieldState }) => (
                        <>
                          <PersonSelect
                            {...field}
                            placeholder={
                              previousTechnicianName &&
                              initialTechnicianId == null
                                ? `تکنسین فعلی: ${previousTechnicianName}`
                                : "انتخاب تکنسین پیوند"
                            }
                            status={fieldState.invalid ? "error" : ""}
                            people={formData.technicians}
                          />
                          <FieldFeedback message={fieldState.error?.message} />
                        </>
                      )}
                    />
                  </div>
                </FormGrid>
              </div>
            )}

            {/* STEP 2: Workers List */}
            {step === 2 && (
              <div className="animate-in fade-in slide-in-from-right-4 duration-300">
                {/* Top Info Bar (Order & Main QR) */}
                <div className="flex justify-between items-center bg-slate-50 dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 mb-6">
                  <div className="flex-1 text-center">
                    <span className="block text-sm text-slate-600 mb-1 dark:text-slate-300">
                      کد سفارش
                    </span>
                    <OrderCustomerIdentity
                      code={orderCode}
                      customer={customerName}
                    />
                  </div>
                  <div className="relative group">
                    <div className="bg-white p-2 rounded-xl border border-slate-200">
                      <QRCodeCanvas value={orderQrContent} size={80} />
                    </div>
                    <div className="absolute top-1/2 right-full mr-4 -translate-y-1/2 hidden group-hover:block transition-all bg-white p-2 rounded-lg shadow-xl z-50">
                      <QRCodeCanvas value={orderQrContent} size={150} />
                    </div>
                  </div>
                </div>

                <GraftingWorkers
                  people={formData.workers}
                  savedWorkers={initialData?.workers}
                  loading={loading}
                  orderCode={orderCode || ""}
                  customerName={customerName}
                />
                <FieldFeedback
                  message={
                    errors.Workers?.root?.message ?? errors.Workers?.message
                  }
                />
              </div>
            )}
          </FormFields>

          <FormActions
            message={
              messageState ??
              (validationAttempted && Object.keys(errors).length
                ? { status: "error", message: INVALID_FORM_MESSAGE }
                : null)
            }
            onCancel={handleClose}
            loading={loading}
            editing={isEdit}
            nextStep={step === 1}
            onBack={step === 2 ? handleBack : undefined}
          />
        </form>
      </FormProvider>
    </Modal>
  );
}
