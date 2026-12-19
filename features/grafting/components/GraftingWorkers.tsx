"use client";

import useModalSelection from "@/shared/hooks/useModalSelection";

import {
  DeleteOutlined,
  PrinterOutlined,
  TeamOutlined,
} from "@ant-design/icons";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import GreenhouseButton from "@/shared/components/GreenhouseButton";
import { FieldFeedback } from "@/shared/components/FormControls";
import {
  distinctWorkerIds,
  workerSelectionOptions,
  type WorkerCardData,
} from "../domain/worker-selection";
import type {
  GraftingCreateDTO,
  GraftingFormData,
  GraftingOperationWithDetails,
} from "../types";
import { WorkerCard, WorkerCardGrid } from "./GraftingWorkerCards";
import GraftingWorkerSelectionModal from "./GraftingWorkerSelectionModal";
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
  loading,
  orderCode,
  customerName,
}: GraftingWorkersProps) {
  const {
    control,
    trigger,
    formState: { errors },
  } = useFormContext<Pick<GraftingCreateDTO, "Workers" | "OrderID">>();
  const { replace, remove } = useFieldArray({ control, name: "Workers" });
  const selection = useModalSelection<true>();
  const workerLabel = useModalSelection<WorkerLabelData>();
  const orderId = useWatch({ control, name: "OrderID" });
  const selected = useWatch({ control, name: "Workers" }) ?? [];
  const fieldIndexes = new Map<number, number[]>();
  selected.forEach(({ PersonID }, index) => {
    const indexes = fieldIndexes.get(PersonID);
    if (indexes) indexes.push(index);
    else fieldIndexes.set(PersonID, [index]);
  });
  const ids = distinctWorkerIds(selected.map(({ PersonID }) => PersonID));
  const options = workerSelectionOptions(people, savedWorkers, ids);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="record-detail-label text-sm" aria-live="polite">
          {ids.length.toLocaleString("fa-IR")} پیوندزن انتخاب شده
        </p>
        <GreenhouseButton
          text={ids.length ? "مدیریت پیوندزنان" : "انتخاب پیوندزنان"}
          icon={<TeamOutlined />}
          variant="soft"
          disabled={loading}
          onClick={() => selection.show(true)}
        />
      </div>
      {ids.length ? (
        <WorkerCardGrid>
          {ids.map((id, index) => {
            const worker: WorkerCardData = options.get(id) ?? { id, name: "" };
            const indexes = fieldIndexes.get(id) ?? [];
            const fieldIndex = indexes[0];
            const workerName = worker.name || "نام ثبت نشده";
            const personCode = worker.personCode || "---";
            return (
              <WorkerCard key={id} worker={worker} position={index + 1}>
                <div className="grid grid-cols-2 gap-2">
                  <GreenhouseButton
                    text="چاپ QR"
                    aria-label={`چاپ QR پیوندزن ${workerName}`}
                    icon={<PrinterOutlined />}
                    variant="secondary"
                    disabled={
                      loading || !orderId || !orderCode || !options.has(id)
                    }
                    onClick={() => {
                      if (!orderId || !orderCode) return;
                      workerLabel.show({
                        workerName,
                        personCode,
                        orderCode,
                        customerName,
                        nationalCode: worker.nationalCode ?? null,
                        orderID: orderId,
                      });
                    }}
                  />
                  <GreenhouseButton
                    text="حذف"
                    aria-label={`حذف پیوندزن ${workerName}`}
                    icon={<DeleteOutlined />}
                    variant="danger-soft"
                    disabled={loading}
                    onClick={() => {
                      remove(indexes);
                      void trigger("Workers");
                    }}
                  />
                </div>
                <FieldFeedback
                  message={errors.Workers?.[fieldIndex]?.PersonID?.message}
                />
              </WorkerCard>
            );
          })}
        </WorkerCardGrid>
      ) : (
        <p className="record-detail-section rounded-xl border p-4 text-center text-sm">
          هنوز هیچ پیوندزنی انتخاب نشده است.
        </p>
      )}
      {selection.value && (
        <GraftingWorkerSelectionModal
          open={selection.open}
          afterClose={selection.afterClose}
          workers={[...options.values()]}
          initialIds={ids}
          onClose={selection.close}
          onConfirm={(chosen) => {
            const workers = distinctWorkerIds(chosen)
              .filter((id) => options.has(id) || fieldIndexes.has(id))
              .map((PersonID) => ({ PersonID }));
            replace(workers);
            void trigger("Workers");
            selection.close();
          }}
        />
      )}
      <WorkerQRModal
        open={workerLabel.open}
        onClose={workerLabel.close}
        afterClose={workerLabel.afterClose}
        workerData={workerLabel.value}
      />
    </div>
  );
}
