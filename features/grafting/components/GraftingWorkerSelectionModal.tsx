"use client";

import { TeamOutlined } from "@ant-design/icons";
import DetailModal from "@/shared/components/DetailModal";
import GreenhouseButton from "@/shared/components/GreenhouseButton";
import { useId, useState } from "react";
import {
  matchesWorker,
  type WorkerSelectionOption,
} from "../domain/worker-selection";
import {
  WorkerCard,
  WorkerCardGrid,
  WorkerSearch,
} from "./GraftingWorkerCards";

export default function GraftingWorkerSelectionModal({
  open,
  afterClose,
  workers,
  initialIds,
  onConfirm,
  onClose,
}: {
  open: boolean;
  afterClose: () => void;
  workers: readonly WorkerSelectionOption[];
  initialIds: readonly number[];
  onConfirm: (ids: number[]) => void;
  onClose: () => void;
}) {
  const prefix = useId();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(() => new Set(initialIds));
  const visible = workers
    .map((worker, index) => ({ worker, position: index + 1 }))
    .filter(({ worker }) => matchesWorker(search, worker));
  const eligible = workers.filter((worker) => worker.eligible);
  const count = selected.size.toLocaleString("fa-IR");

  return (
    <DetailModal
      open={open}
      onClose={onClose}
      afterClose={afterClose}
      title="انتخاب پیوندزنان"
      icon={<TeamOutlined />}
      width={850}
    >
      <WorkerSearch value={search} onChange={setSearch} />
      <div className="flex flex-wrap items-center gap-2">
        <GreenhouseButton
          text="انتخاب همه"
          variant="soft"
          disabled={eligible.every(({ id }) => selected.has(id))}
          onClick={() =>
            setSelected(
              (current) =>
                new Set([...current, ...eligible.map(({ id }) => id)]),
            )
          }
        />
        <GreenhouseButton
          text="لغو انتخاب همه"
          variant="secondary"
          disabled={!selected.size}
          onClick={() => setSelected(new Set())}
        />
        <p className="record-detail-label text-sm" aria-live="polite">
          {count} نفر انتخاب شده
        </p>
      </div>
      <div className="max-h-[min(54dvh,34rem,max(5rem,calc(100dvh_-_16rem)))] min-h-0 overflow-y-auto p-1">
        {visible.length ? (
          <WorkerCardGrid>
            {visible.map(({ worker, position }) => {
              const inputId = `${prefix}-${worker.id}`;
              return (
                <WorkerCard
                  key={worker.id}
                  worker={worker}
                  position={position}
                  selected={selected.has(worker.id)}
                  control={
                    <>
                      <label
                        htmlFor={inputId}
                        className="absolute inset-0 cursor-pointer rounded-xl"
                      >
                        <span className="sr-only">
                          {worker.name || "پیوندزن"}، ردیف{" "}
                          {position.toLocaleString("fa-IR")}
                        </span>
                      </label>
                      <input
                        id={inputId}
                        type="checkbox"
                        className="relative z-10 size-4 shrink-0 cursor-pointer accent-emerald-600"
                        checked={selected.has(worker.id)}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setSelected((current) => {
                            const next = new Set(current);
                            if (checked) next.add(worker.id);
                            else next.delete(worker.id);
                            return next;
                          });
                        }}
                      />
                    </>
                  }
                />
              );
            })}
          </WorkerCardGrid>
        ) : (
          <p className="record-detail-section rounded-xl border p-4 text-center text-sm">
            {workers.length
              ? "پیوندزنی با این نام یا کد پیدا نشد."
              : "پیوندزنی برای انتخاب وجود ندارد."}
          </p>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <GreenhouseButton text="انصراف" variant="secondary" onClick={onClose} />
        <GreenhouseButton
          text={`تأیید انتخاب (${count})`}
          onClick={() => onConfirm([...selected])}
        />
      </div>
    </DetailModal>
  );
}
