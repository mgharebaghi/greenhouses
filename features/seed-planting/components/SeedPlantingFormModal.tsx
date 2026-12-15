"use client";

import { PURE_PERLITE } from "@/shared/domain/planting";
import ProductionTraySelect, {
  ProductionTraySummary,
  useProductionTrayOptions,
} from "@/features/tray-types/components/ProductionTraySelect";
import {
  productionTrayRevision,
  selectedProductionTray,
} from "@/features/tray-types/domain/production-choice";

import { loadFormOptions } from "@/shared/forms/load-options";

import {
  DatePicker,
  Form,
  FormActions,
  FormGrid,
  FormItem,
  InputNumber,
  Select,
} from "@/shared/components/FormControls";
import QRCodeCanvas from "@/shared/components/QRCodeCanvas";
import { SeedTypePicker } from "@/shared/components/SeedType";

import { seedPlantingTrayCount } from "../domain/tray-count";
import { seedPlantingInputSchema } from "../schema";

import { publicOrderUrl } from "@/shared/config/public-urls";

import Modal from "@/shared/components/FormModal";
import { applyFieldErrors } from "@/shared/forms/field-errors";
import { submitForm, type RefreshFormList } from "@/shared/forms/submit";
import useSavedForm from "@/shared/forms/useSavedForm";

import { getGreenhouseOptions } from "@/features/greenhouses/actions";
import { getProductionOrderOptions } from "@/features/orders/actions";
import ProductionOrderSelect from "@/features/orders/components/ProductionOrderSelect";
import type { ProductionOrderOption } from "@/features/orders/types/options";
import PersonSelect from "@/features/people/components/PersonSelect";
import type { PersonChoice } from "@/features/people/types/options";
import {
  createSeedPlanting,
  getTechnicians,
  updateSeedPlanting,
} from "@/features/seed-planting/actions";

import { useEffect, useState } from "react";

// Types
type SelectOption = {
  label: import("react").ReactNode;
  value: string | number;
};

import type { SeedPlantingDetails } from "../types/details";

export default function SeedPlantingFormModal({
  modalOpen,
  setModalOpen,
  record,
  refreshData,
}: {
  modalOpen: boolean;
  setModalOpen: (open: boolean) => void;
  record?: SeedPlantingDetails | null;
  refreshData: RefreshFormList;
}) {
  const savedForm = useSavedForm();
  const [loading, setLoading] = useState(false);
  const [modalMsg, setModalMsg] = useState<{
    status: "ok" | "error";
    message: string;
  } | null>(null);
  const [orders, setOrders] = useState<ProductionOrderOption[]>([]);
  const [technicians, setTechnicians] = useState<PersonChoice[]>([]);
  const [greenhouses, setGreenhouses] = useState<SelectOption[]>([]);
  const [form] = Form.useForm();
  const [mounted, setMounted] = useState(false);

  // State for the custom logic
  const orderId = Form.useWatch("OrderID", form);
  const planted = Form.useWatch("SeedPlantingNumber", form);
  const catalog = useProductionTrayOptions(modalOpen);
  const trayId: number | null | undefined = Form.useWatch("TrayID", form);
  const selectedTray = selectedProductionTray(catalog.records, trayId);
  const tray =
    selectedTray ??
    (trayId != null && catalog.loading && trayId === record?.TrayID
      ? record?.tray
      : null);
  const trayCount =
    seedPlantingTrayCount(planted, tray?.TrayHoleNumber) ??
    ((trayId ?? null) === (record?.TrayID ?? null) ? record?.TrayNumber : null);
  const selectedOrder = orders.find((order) => order.ID === orderId);
  const [seedType, setSeedType] = useState<boolean | null>(null); // true = Scion, false = Rootstock

  const isEdit = !!record;
  const modalTitle = isEdit ? "ویرایش کشت بذر" : "کاشت بذور";
  const modalSubTitle = "اطلاعات مربوط به کشت بذر را وارد کنید";

  useEffect(() => {
    let cancelOptions: (() => void) | undefined;
    const fetchInitialData = async (isCurrent: () => boolean) => {
      const [ordersData, techniciansData, greenhousesData] = await Promise.all([
        getProductionOrderOptions(),
        getTechnicians(),
        getGreenhouseOptions(),
      ]);

      if (!isCurrent()) return;
      setOrders(ordersData);
      setTechnicians(techniciansData);
      setGreenhouses(
        greenhousesData.map((g) => ({ label: g.GreenhouseName, value: g.ID })),
      );
    };

    setMounted(true);
    if (modalOpen) {
      setModalMsg(null);
      cancelOptions = loadFormOptions(fetchInitialData, setModalMsg);
      if (record) {
        // Populate form
        form.setFieldsValue({
          ...record,
          TrayID: record.TrayID,
          TechnicianPersonID: record.TechnicianID ?? undefined,
          PlantingDate: record.PlantingDate ?? null,
          GerminationDate: record.GerminationDate ?? null,
        });
        setSeedType(record.SeedType ?? null);
      } else {
        form.resetFields();
        setSeedType(null);
      }
    }
    return cancelOptions;
  }, [modalOpen, record, form]);

  const handleSeedTypeChange = (type: boolean) => {
    setSeedType(type);
    form.setFieldValue("SeedType", type);
  };

  const handleClose = () => {
    setModalMsg(null);
    setModalOpen(false);
  };

  const handleSubmit = async (
    values: Omit<
      import("zod").input<typeof seedPlantingInputSchema>,
      "TrayRevision"
    >,
  ) => {
    if (loading || savedForm.saved) return;
    await submitForm(
      async () => {
        if (seedType === null) {
          setModalMsg({
            status: "error",
            message: "لطفاً نوع بذر (گیاه پایه یا پیوندک) را مشخص کنید",
          });
          return;
        }

        setLoading(true);
        setModalMsg(null);

        const chosen =
          catalog.loading || catalog.error
            ? undefined
            : selectedProductionTray(catalog.records, values.TrayID);
        if (!chosen) {
          form.setFields([
            { name: "TrayID", errors: ["نوع سینی معتبر انتخاب کنید."] },
          ]);
          return;
        }

        const dataToSubmit = {
          TrayRevision: productionTrayRevision(chosen),
          ...values,
          SeedType: seedType,
        };

        let res;
        if (isEdit && record) {
          res = await updateSeedPlanting(record.ID, dataToSubmit);
        } else {
          res = await createSeedPlanting(dataToSubmit);
        }

        applyFieldErrors(form, res);
        if (
          "fieldErrors" in res &&
          typeof res.fieldErrors === "object" &&
          res.fieldErrors &&
          "TrayID" in res.fieldErrors
        ) {
          form.setFieldValue("TrayID", null);
          catalog.reload();
        }
        if (res.status === "ok") {
          await savedForm.complete(res.message, refreshData, handleClose);
        } else {
          setModalMsg({ status: "error", message: res.message });
        }
      },
      (feedback) => setModalMsg(feedback),
      () => {
        setLoading(false);
      },
    );
  };

  if (!mounted) return null;

  return (
    <Modal
      open={modalOpen}
      onClose={handleClose}
      busy={loading}
      savedForm={savedForm}
      heading={modalTitle}
      description={modalSubTitle}
      editing={isEdit}
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={handleSubmit}
        fieldsClassName="space-y-5"
        actions={
          <FormActions
            message={modalMsg}
            onCancel={handleClose}
            loading={loading}
            editing={isEdit}
          />
        }
      >
        {/* Order & Seed Type Section - Card Style */}
        <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl border-2 border-slate-100 dark:border-slate-700 shadow-sm transition-all duration-300">
          <div className="flex flex-col-reverse md:flex-row gap-6">
            {/* Inputs Column */}
            <div className="flex-1 space-y-5">
              <FormItem
                label={
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    کد سفارش
                  </span>
                }
                name="OrderID"
                rules={[{ required: true, message: "انتخاب سفارش الزامی است" }]}
                className="mb-0"
              >
                <ProductionOrderSelect
                  orders={orders}
                  allowClear
                  disabled={isEdit}
                />
              </FormItem>

              {selectedOrder && (
                <SeedTypePicker
                  value={seedType}
                  onChange={handleSeedTypeChange}
                  rootstock={selectedOrder.rootstockVariety}
                  scion={selectedOrder.scionVariety}
                />
              )}
            </div>

            {/* QR Code Column */}
            {selectedOrder && (
              <div className="flex flex-col items-center justify-start py-1 animate-in zoom-in-90 duration-300">
                <div
                  role="img"
                  aria-label="کد QR سفارش"
                  className="bg-white p-2 rounded-xl border-2 border-slate-200 shadow-sm"
                >
                  <QRCodeCanvas
                    value={publicOrderUrl(selectedOrder.ID)}
                    size={128}
                    margin={1}
                    className="w-28 h-28 md:w-32 md:h-32 object-contain"
                    style={{ imageRendering: "pixelated" }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Planting Date & Count */}
          <FormGrid className="mt-5">
            <FormItem
              label={
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  تاریخ کاشت
                </span>
              }
              name="PlantingDate"
              rules={[{ required: true }]}
            >
              <DatePicker />
            </FormItem>
            <FormItem
              label={
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  تعداد بذر کاشته شده
                </span>
              }
              name="SeedPlantingNumber"
              rules={[{ required: true }]}
            >
              <InputNumber min={0} />
            </FormItem>
          </FormGrid>
        </div>

        {/* Section 2: Tray Info & Location */}
        <FormGrid title="اطلاعات سینی و گلخانه" columns={3}>
          <FormItem label="نام گلخانه" name="GreenhouseID">
            <Select
              options={greenhouses}

              placeholder="انتخاب گلخانه"
            />
          </FormItem>

          <FormItem
            label="تکنسین مسئول"
            name="TechnicianPersonID"
            getValueFromEvent={(value: number | undefined) => value ?? null}
            rules={[{ required: true }]}
          >
            <PersonSelect
              people={technicians}
              placeholder={
                [record?.technician?.FirstName, record?.technician?.LastName]
                  .filter(Boolean)
                  .join(" ") || "انتخاب تکنسین"
              }
            />
          </FormItem>

          <FormItem
            label="نوع سینی"
            name="TrayID"
            rules={[{ required: true, message: "نوع سینی را انتخاب کنید." }]}
          >
            <ProductionTraySelect catalog={catalog} editing={isEdit} />
          </FormItem>

          <ProductionTraySummary tray={tray} count={trayCount} />
        </FormGrid>

        {/* Section 3: Bedding Info */}
        <FormGrid title="اطلاعات بستر کشت" columns={3}>
          <FormItem label="بستر کشت" name="PlantingBed">
            <Select
              options={[
                { label: "کوکوپیت خالص", value: "کوکوپیت خالص" },
                { label: PURE_PERLITE, value: PURE_PERLITE },
                {
                  label: "مخلوط کوکوپیت و پرلیت",
                  value: "مخلوط کوکوپیت و پرلیت",
                },
                {
                  label: "مخلوط پیت ماس و پرلیت",
                  value: "مخلوط پیت ماس و پرلیت",
                },
              ]}
            />
          </FormItem>
          <FormItem label="نسبت مخلوط" name="PlantingBedRatio">
            <InputNumber placeholder="مثلا 1.7" step={0.1} />
          </FormItem>
          <FormItem label="تاریخ ورود به اتاق جوانه زنی" name="GerminationDate">
            <DatePicker />
          </FormItem>
        </FormGrid>
      </Form>
    </Modal>
  );
}
