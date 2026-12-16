"use client";

import { loadFormOptions } from "@/shared/forms/load-options";

import {
  DatePicker,
  Form,
  FormActions,
  FormGrid,
  FormItem,
  Input,
  InputNumber,
} from "@/shared/components/FormControls";

import SeedPackageSelect from "@/features/seed-packages/components/SeedPackageSelect";
import type { SeedPackageOption } from "@/features/seed-packages/types/details";
import type { z } from "zod";
import { orderUpdateSchema } from "../schema";
import type { OrderDetails } from "../types/details";

import Modal from "@/shared/components/FormModal";
import { applyFieldErrors } from "@/shared/forms/field-errors";
import { submitForm, type RefreshFormList } from "@/shared/forms/submit";
import useSavedForm from "@/shared/forms/useSavedForm";

import { previewOrderCode } from "@/features/orders/actions";
import DocumentUploadFeedback from "./DocumentUploadFeedback";
import {
  emptyDocumentEdits,
  OrderDocumentEditor,
  type DocumentEdits,
} from "./OrderDocuments";
import {
  openDocumentSubmission,
  sendDocumentSubmission,
  submissionUrl,
  type UploadState,
} from "./document-upload";
import { getOrderPersonOptions } from "@/features/people/actions";
import PersonSelect from "@/features/people/components/PersonSelect";
import { nationalIdentifierLabel } from "@/features/people/domain/options";
import type { PersonChoice } from "@/features/people/types/options";
import { getSeedPackageOptions } from "@/features/seed-packages/actions";
import { getSupplierOptions } from "@/features/suppliers/actions";
import { supplierName } from "@/features/suppliers/domain/name";

import { CheckCircleOutlined } from "@ant-design/icons";

import { useEffect, useRef, useState } from "react";

function seedProducer(
  pkg: Pick<SeedPackageOption, "ProducerCompany" | "supplier">,
) {
  return (
    pkg.ProducerCompany?.trim() ||
    (pkg.supplier ? supplierName(pkg.supplier) : "—")
  );
}

interface OrdersFormModalProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  data?: OrderDetails | null;
  refreshData: RefreshFormList;
}

export default function OrdersFormModal({
  open,
  setOpen,
  data,
  refreshData,
}: OrdersFormModalProps) {
  const [form] = Form.useForm();
  const savedForm = useSavedForm();
  const [internalLoading, setInternalLoading] = useState(false);
  const submitting = useRef(false);
  const submission = useRef<{ token: string; body: FormData } | null>(null);
  const abortUpload = useRef<AbortController | null>(null);
  const [edits, setEdits] = useState<DocumentEdits>(emptyDocumentEdits);
  const [upload, setUpload] = useState<UploadState | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [retryBlocked, setRetryBlocked] = useState(false);
  const [message, setMessage] = useState<{
    status: "ok" | "error";
    message: string;
  } | null>(null);

  const [customers, setCustomers] = useState<PersonChoice[]>([]);
  const [managers, setManagers] = useState<PersonChoice[]>([]);
  const [suppliers, setSuppliers] = useState<
    Awaited<ReturnType<typeof getSupplierOptions>>
  >([]);
  const customerId = Form.useWatch("CustomerPersonID", form);
  const customerKind =
    customers.find((customer) => customer.id === customerId)?.legal ?? null;
  const [seedPackages, setSeedPackages] = useState<SeedPackageOption[]>([]);

  // Derived states for auto-fill logic
  const [rootstockDetails, setRootstockDetails] = useState<{
    plantTitle: string;
    variety: string;
    producer: string;
  } | null>(null);
  const [scionDetails, setScionDetails] = useState<{
    plantTitle: string;
    variety: string;
    producer: string;
  } | null>(null);

  const isEditMode = !!data;
  const [suggestedCode, setSuggestedCode] = useState<string | null>(null);
  useEffect(() => {
    setSuggestedCode(null);
    if (!open || isEditMode) return;
    let active = true;
    void previewOrderCode()
      .then((result) => {
        if (active)
          setSuggestedCode(result.status === "ok" ? result.code : null);
      })
      .catch(() => {
        if (active) setSuggestedCode(null);
      });
    return () => {
      active = false;
    };
  }, [open, isEditMode]);

  // Selected item extra info states
  const [selectedCustomer, setSelectedCustomer] = useState<string | null>(null);
  const [selectedManager, setSelectedManager] = useState<string | null>(null);
  const [selectedSupplier, setSelectedSupplier] = useState<string | null>(null);

  useEffect(() => {
    const fetchOptions = async (isCurrent: () => boolean) => {
      const [people, suppliersData, seedsData] = await Promise.all([
        getOrderPersonOptions(),
        getSupplierOptions(),
        getSeedPackageOptions(),
      ]);

      if (!isCurrent()) return;
      setCustomers(people.customers);
      setManagers(people.managers);
      setSuppliers(suppliersData);

      if (seedsData) {
        setSeedPackages(seedsData);
      }
    };

    let cancelOptions: (() => void) | undefined;
    if (open) {
      cancelOptions = loadFormOptions(fetchOptions, setMessage);
      setMessage(null);
      if (isEditMode && data) {
        // Populate form
        form.setFieldsValue({
          CustomerPersonID: data.CustomerID ?? undefined,
          ManagerPersonID: data.ProjectManager ?? undefined,
          SupplierID: data.SupplierID,
          OrderCount: data.OrderCount,
          OrderDate: data.OrderDate ?? null,
          RootstockID: data.RootstockID,
          ScionID: data.ScionID,
        });

        if (data.customer) {
          setSelectedCustomer(data.customer.NationalCode);
        }
        if (data.projectManager) {
          setSelectedManager(data.projectManager.NationalCode);
        }
        if (data.supplier) {
          setSelectedSupplier(data.supplier.LicenseNumber);
        }

        // Trigger auto-fill logic manually for edit mode
        if (data.rootstockPackage) {
          const pkg = data.rootstockPackage;
          setRootstockDetails({
            plantTitle: pkg.variety?.plant?.CommonName || "—",
            variety: pkg.variety?.VarietyName || "—",
            producer: seedProducer(pkg),
          });
        }
        if (data.scionPackage) {
          const pkg = data.scionPackage;
          setScionDetails({
            plantTitle: pkg.variety?.plant?.CommonName || "—",
            variety: pkg.variety?.VarietyName || "—",
            producer: seedProducer(pkg),
          });
        }
      } else {
        form.resetFields();
        setRootstockDetails(null);
        setScionDetails(null);
        setSelectedCustomer(null);
        setSelectedManager(null);
        setSelectedSupplier(null);
      }
    }
    return cancelOptions;
  }, [open, data, isEditMode, form]);

  const handlePersonChange = (value: number, type: "customer" | "manager") => {
    const person = (type === "customer" ? customers : managers).find(
      (p) => p.id === value,
    );
    if (type === "customer") {
      setSelectedCustomer(person?.nationalCode || null);
    } else {
      setSelectedManager(person?.nationalCode || null);
    }
  };

  const handleSupplierChange = (value: number) => {
    const supplier = suppliers.find((s) => s.id === value);
    setSelectedSupplier(supplier?.licenseNumber || null);
  };

  const handleRootstockChange = (value: number) => {
    const pkg = availableSeedPackages.get(value);
    if (pkg) {
      setRootstockDetails({
        plantTitle: pkg.variety?.plant?.CommonName || "—",
        variety: pkg.variety?.VarietyName || "—",
        producer: seedProducer(pkg),
      });
    } else {
      setRootstockDetails(null);
    }
  };

  const handleScionChange = (value: number) => {
    const pkg = availableSeedPackages.get(value);
    if (pkg) {
      setScionDetails({
        plantTitle: pkg.variety?.plant?.CommonName || "—",
        variety: pkg.variety?.VarietyName || "—",
        producer: seedProducer(pkg),
      });
    } else {
      setScionDetails(null);
    }
  };

  const handleFinish = async (values: z.input<typeof orderUpdateSchema>) => {
    if (submitting.current || savedForm.saved || retryBlocked) return;
    submitting.current = true;
    await submitForm(
      async () => {
        setInternalLoading(true);
        setMessage(null);
        const url = submissionUrl(data?.ID ?? null);
        if (!submission.current) {
          if (
            [...edits.added, ...edits.edited].some((item) => !item.name.trim())
          ) {
            setMessage({
              status: "error",
              message: "نام تمام اسناد را وارد کنید.",
            });
            return;
          }
          const ready = await openDocumentSubmission(url);
          if (!("token" in ready) || !ready.token) {
            setMessage({
              status: "error",
              message: ready.message ?? "آماده‌سازی ثبت انجام نشد.",
            });
            return;
          }
          const body = new FormData();
          body.set("order", JSON.stringify(values));
          body.set(
            "documents",
            JSON.stringify({
              add: edits.added.map(({ name, type, description }) => ({
                name,
                type,
                description,
              })),
              remove: edits.removed,
              edit: edits.edited.filter(
                (item) => !edits.removed.includes(item.id),
              ),
            }),
          );
          for (const item of edits.added) body.append("file", item.file);
          submission.current = { token: ready.token, body };
        }
        const { token, body } = submission.current;
        const abort = new AbortController();
        abortUpload.current = abort;
        let result;
        try {
          result = await sendDocumentSubmission(
            url,
            token,
            body,
            abort.signal,
            setUpload,
          );
        } catch {
          setUncertain(true);
          setMessage({
            status: "error",
            message:
              "پاسخ سرور نرسید. برای بررسی یا تلاش دوباره، همان فرم را دوباره ذخیره کنید؛ درخواست قبلی تکراری ثبت نمی‌شود.",
          });
          return;
        }
        setUpload(null);
        if (result.status === "ok") {
          submission.current = null;
          setUncertain(false);
          await savedForm.complete(result.message, refreshData, handleClose);
        } else {
          const pending = result.pending === true;
          const blocked = result.retryBlocked === true;
          setUncertain(pending || blocked);
          setRetryBlocked(blocked);
          if (!pending && !blocked) submission.current = null;
          applyFieldErrors(form, result);
          setMessage({
            status: "error",
            message: result.fieldErrors?.documents?.[0] ?? result.message,
          });
        }
      },
      (feedback) => setMessage(feedback),
      () => {
        abortUpload.current = null;
        setUpload(null);
        submitting.current = false;
        setInternalLoading(false);
      },
    );
  };

  const handleClose = () => {
    submission.current = null;
    setEdits(emptyDocumentEdits);
    setUncertain(false);
    setRetryBlocked(false);
    savedForm.reset();
    setOpen(false);
    setSuggestedCode(null);
    setMessage(null);
    if (!isEditMode) {
      form.resetFields();
      setSelectedCustomer(null);
      setSelectedManager(null);
      setSelectedSupplier(null);
    }
  };

  // Seed Package Options for Select
  const availableSeedPackages = new Map(
    seedPackages.map((pkg) => [pkg.ID, pkg]),
  );
  for (const pkg of [data?.rootstockPackage, data?.scionPackage]) {
    if (pkg && !availableSeedPackages.has(pkg.ID))
      availableSeedPackages.set(pkg.ID, pkg);
  }
  const packageChoices = Array.from(availableSeedPackages.values());

  const renderInfoCard = (label: string, value: string | null | undefined) => {
    if (!value) return null;
    return (
      <div className="mt-2 bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-100 rounded-lg px-3 py-1.5 flex items-center justify-between shadow-sm animate-fadeIn dark:border-sky-800 dark:from-sky-950 dark:to-slate-900">
        <div className="flex items-center gap-2">
          <CheckCircleOutlined className="text-blue-600 text-xs dark:text-sky-300" />
          <span className="text-xs text-blue-700 font-bold dark:text-sky-200">
            {label}
          </span>
        </div>
        <span className="text-sm font-mono font-bold text-slate-700 tracking-wider bg-white/50 px-2 rounded dark:bg-slate-800 dark:text-slate-100">
          {value}
        </span>
      </div>
    );
  };

  const renderSeedSection = (
    title: string,
    formName: string,
    details: { plantTitle: string; variety: string; producer: string } | null,
    onChange: (val: number) => void,
  ) => (
    <FormGrid title={title}>
      {/* Row 1 */}
      <FormItem
        name={formName}
        label={<span className="font-semibold">بسته بذر</span>}
        className="mb-0"
      >
        <SeedPackageSelect packages={packageChoices} onChange={onChange} />
      </FormItem>

      <div className="flex flex-col gap-1">
        <span className="record-form-label">عنوان گیاه</span>
        <Input value={details?.plantTitle || "—"} readOnly />
      </div>

      {/* Row 2 */}
      <div className="flex flex-col gap-1">
        <span className="record-form-label">واریته - رقم</span>
        <Input value={details?.variety || "—"} readOnly />
      </div>

      <div className="flex flex-col gap-1">
        <span className="record-form-label">کمپانی تولید کننده</span>
        <Input value={details?.producer || "—"} readOnly />
      </div>
    </FormGrid>
  );

  return (
    <Modal
      open={open}
      onClose={handleClose}
      busy={internalLoading}
      savedForm={savedForm}
      destroyOnHidden
      heading={isEditMode ? "ویرایش سفارش" : "ثبت سفارش جدید"}
      description={"اطلاعات سفارش را با دقت وارد کنید"}
      editing={isEditMode}
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={handleFinish}
        requiredMark={(label, { required }) => (
          <span className="inline-flex items-baseline gap-1">
            {label}
            {required && (
              <span aria-hidden="true" className="text-rose-500">
                *
              </span>
            )}
          </span>
        )}
        actions={
          <FormActions
            message={message}
            onCancel={handleClose}
            loading={internalLoading}
            submitDisabled={retryBlocked}
            leadingAction={
              open && (
                <OrderDocumentEditor
                  key={data?.ID ?? "new"}
                  orderId={data?.ID ?? null}
                  edits={edits}
                  onChange={setEdits}
                  disabled={
                    internalLoading || uncertain || Boolean(savedForm.saved)
                  }
                />
              )
            }
            statusContent={
              upload ? (
                edits.added.length > 0 ? (
                  <DocumentUploadFeedback
                    mode="upload"
                    state={upload}
                    alsoDeleting={edits.removed.length > 0}
                    cancel={() => abortUpload.current?.abort()}
                  />
                ) : edits.removed.length > 0 ? (
                  <DocumentUploadFeedback mode="delete" />
                ) : null
              ) : !savedForm.saved &&
                (edits.added.length > 0 || edits.removed.length > 0) ? (
                <DocumentUploadFeedback
                  mode="pending"
                  added={edits.added.length}
                  removed={edits.removed.length}
                />
              ) : null
            }
            editing={isEditMode}
          />
        }
      >
        {/* General Info */}
        <FormGrid title="مشخصات سفارش" columns={3}>
          <FormItem
            htmlFor="order-code-display"
            label={<span className="font-semibold">کد سفارش</span>}
          >
            <Input
              id="order-code-display"
              readOnly
              dir="ltr"
              value={
                isEditMode ? (data?.OrderCode ?? "—") : (suggestedCode ?? "—")
              }
            />
          </FormItem>

          <FormItem
            name="OrderCount"
            label={<span className="font-semibold">تعداد سفارش</span>}
            rules={[{ required: true }]}
          >
            <InputNumber placeholder="0" controls={false} />
          </FormItem>

          <FormItem
            name="OrderDate"
            label={<span className="font-semibold">تاریخ ثبت سفارش</span>}
          >
            <DatePicker />
          </FormItem>
        </FormGrid>

        <FormGrid title="اشخاص و تأمین‌کننده" columns={3}>
          <div className="flex flex-col">
            <FormItem
              name="CustomerPersonID"
              label={<span className="font-semibold">نام مشتری</span>}
              required
              rules={[{ required: data?.CustomerID == null }]}
              className="mb-0"
            >
              <PersonSelect
                people={customers}
                onChange={(val) => handlePersonChange(val, "customer")}
                placeholder={
                  data?.customer
                    ? [data.customer.FirstName, data.customer.LastName]
                        .filter(Boolean)
                        .join(" ")
                    : "انتخاب کنید"
                }
              />
            </FormItem>
            {renderInfoCard(
              `${nationalIdentifierLabel(customerKind)} مشتری`,
              selectedCustomer,
            )}
          </div>

          <div className="flex flex-col">
            <FormItem
              name="ManagerPersonID"
              label={<span className="font-semibold">مدیر پروژه</span>}
              required
              rules={[{ required: data?.ProjectManager == null }]}
              className="mb-0"
            >
              <PersonSelect
                people={managers}
                onChange={(val) => handlePersonChange(val, "manager")}
                placeholder={
                  data?.projectManager
                    ? [
                        data.projectManager.FirstName,
                        data.projectManager.LastName,
                      ]
                        .filter(Boolean)
                        .join(" ")
                    : "انتخاب کنید"
                }
              />
            </FormItem>
            {renderInfoCard("کد ملی مدیر", selectedManager)}
          </div>

          <div className="flex flex-col">
            <FormItem
              name="SupplierID"
              label={<span className="font-semibold">نام مجری</span>}
              rules={[{ required: true }]}
              className="mb-0"
            >
              <PersonSelect
                people={suppliers}
                onChange={handleSupplierChange}
                placeholder="انتخاب کنید"
              />
            </FormItem>
            {renderInfoCard("شناسه", selectedSupplier)}
          </div>
        </FormGrid>

        {renderSeedSection(
          "بذر پایه Rootstock",
          "RootstockID",
          rootstockDetails,
          handleRootstockChange,
        )}
        {renderSeedSection(
          "بذر پیوندک Scion",
          "ScionID",
          scionDetails,
          handleScionChange,
        )}
      </Form>
    </Modal>
  );
}
