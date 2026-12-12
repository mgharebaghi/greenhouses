"use client";

import PersonSelect from "@/features/people/components/PersonSelect";
import { personOptionLabel } from "@/features/people/domain/options";
import { FieldFeedback } from "@/shared/components/FormControls";

import {
  DeleteOutlined,
  PlusCircleOutlined,
  PrinterOutlined,
} from "@ant-design/icons";
import { Tooltip } from "antd";
import GreenhouseButton from "@/shared/components/GreenhouseButton";
import { useState } from "react";
import { Controller, useFieldArray, useFormContext } from "react-hook-form";
import type { GraftingFormData, GraftingOperationWithDetails } from "../types";
import WorkerQRModal, { type WorkerLabelData } from "./WorkerQRModal";

interface GraftingWorkersProps {
  people: GraftingFormData["workers"];
  savedWorkers?: GraftingOperationWithDetails["workers"];
  loading?: boolean;
  orderCode: string;
  customerName?: string | null;
}

export default function GraftingWorkers({
  people,
  savedWorkers = [],
  orderCode,
  customerName,
}: GraftingWorkersProps) {
  const { control, watch } = useFormContext();
  const { fields, append, remove } = useFieldArray({
    control,
    name: "Workers",
  });

  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [selectedWorkerForPrint, setSelectedWorkerForPrint] =
    useState<WorkerLabelData | null>(null);

  // Watch OrderID from form for QR link
  const orderID = watch("OrderID");

  const historicalPerson = (value: number) =>
    savedWorkers.find((worker) => worker.GraftWorkerID === -value)?.person;

  // Helper to print QR
  const handlePrint = (index: number) => {
    const workerId = watch(`Workers.${index}.PersonID`);
    const worker =
      workerId > 0
        ? people.find((person) => person.id === workerId)
        : undefined;
    const historical = historicalPerson(workerId);
    if ((worker || historical) && orderCode && orderID) {
      setSelectedWorkerForPrint({
        workerName:
          worker?.label ??
          [historical?.FirstName, historical?.LastName]
            .filter(Boolean)
            .join(" "),
        personCode: worker?.personCode || historical?.PersonCode || "---",
        nationalCode: worker?.nationalCode ?? historical?.NationalCode ?? null,
        orderCode,
        customerName,
        orderID: orderID,
      });
      setIsPrintModalOpen(true);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-800 p-3 sm:p-5 rounded-2xl border-2 border-green-500/30 shadow-sm transition-all duration-300 relative">
      <div className="space-y-3">
        {fields.map((item, index) => {
          return (
            <div
              key={item.id}
              className="grid min-w-0 grid-cols-2 sm:grid-cols-12 gap-2 sm:gap-3 items-center animate-in fade-in slide-in-from-top-1 duration-200"
            >
              {/* Actions Column (Print, Delete, Add) */}
              <div className="col-span-2 sm:col-span-3 flex flex-wrap items-center justify-center gap-1">
                <Tooltip title="چاپ">
                  <GreenhouseButton
                    icon={<PrinterOutlined />}
                    aria-label="چاپ"
                    variant="secondary"
                    onClick={() => handlePrint(index)}
                  />
                </Tooltip>
                <Tooltip title="حذف">
                  <GreenhouseButton
                    icon={<DeleteOutlined />}
                    aria-label="حذف"
                    variant="danger-soft"
                    onClick={() => remove(index)}
                  />
                </Tooltip>
                <Tooltip title="افزودن جدید">
                  <GreenhouseButton
                    icon={<PlusCircleOutlined />}
                    aria-label="افزودن جدید"
                    variant="soft"
                    onClick={() => append({ PersonID: null })}
                  />
                </Tooltip>
              </div>

              {/* Name & National Code Select */}
              <div className="col-span-2 min-w-0 sm:col-span-9">
                <Controller
                  control={control}
                  name={`Workers.${index}.PersonID`}
                  rules={{ deps: "Workers" }}
                  render={({ field, fieldState }) => (
                    <>
                      <PersonSelect
                        {...field}
                        aria-label="نام و کد ملی پیوندزن"
                        placeholder="جست‌وجوی نام یا کد ملی پیوندزن"
                        people={people}
                        labelRender={({ value, label }) => {
                          const person = historicalPerson(Number(value));
                          return person
                            ? personOptionLabel({
                                id: Number(value),
                                label:
                                  [person.FirstName, person.LastName]
                                    .filter(Boolean)
                                    .join(" ") || "بدون نام",
                                legal: false,
                                nationalCode: person.NationalCode ?? null,
                              })
                            : label;
                        }}
                        status={fieldState.invalid ? "error" : ""}
                      />
                      <FieldFeedback message={fieldState.error?.message} />
                    </>
                  )}
                />
              </div>
            </div>
          );
        })}

        {/* Empty State / Initial Add Button if list is empty */}
        {fields.length === 0 && (
          <div className="text-center py-8 border-2 border-dashed border-slate-200 rounded-xl">
            <p className="text-slate-600 mb-4 dark:text-slate-300">
              هیچ فردی اضافه نشده است
            </p>
            <GreenhouseButton
              text="افزودن اولین فرد"
              variant="soft"
              onClick={() => append({ PersonID: null })}
              icon={<PlusCircleOutlined />}
            />
          </div>
        )}
      </div>
      <WorkerQRModal
        open={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        workerData={selectedWorkerForPrint}
      />
    </div>
  );
}
