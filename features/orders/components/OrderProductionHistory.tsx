"use client";

import { ApartmentOutlined } from "@ant-design/icons";
import { useCallback, useId, useLayoutEffect, useRef } from "react";
import DataLoadError from "@/shared/components/DataLoadError";
import { formatPersianDate } from "@/shared/dates/calendar";
import useRemoteList from "@/shared/hooks/useRemoteList";
import { getOrderProductionHistory } from "../actions";
import type {
  OrderProductionPhase,
  OrderProductionSeedDetail,
  OrderProductionStage,
} from "../types/production-history";

const phaseLabels: Record<OrderProductionPhase, string> = {
  planting: "کاشت بذر",
  germination: "اتاق جوانه‌زنی",
  greenhouse: "پرورش نشاء در گلخانه",
  "cold-room": "سردخانه",
  grafting: "پیوندزنی",
};

function StageDate({ label, date }: { label: string; date: string }) {
  return (
    <div className="inline-flex items-baseline gap-1 whitespace-nowrap">
      <dt className="record-detail-label">{label}</dt>
      <dd className="font-semibold tabular-nums">
        <time dateTime={date} dir="ltr">
          {formatPersianDate(date)}
        </time>
      </dd>
    </div>
  );
}

function StageFacts({
  phase,
  facts,
}: {
  phase: OrderProductionPhase;
  facts: Pick<OrderProductionStage, "locations" | "entryDate" | "exitDate">;
}) {
  const { locations, entryDate, exitDate } = facts;
  const entryLabel =
    phase === "planting" ? "کاشت" : phase === "grafting" ? "پیوند" : "ورود";
  return (
    <>
      {(entryDate || exitDate) && (
        <dl className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs leading-5">
          {entryDate && <StageDate label={entryLabel} date={entryDate} />}
          {exitDate && <StageDate label="خروج" date={exitDate} />}
        </dl>
      )}
      {locations.length > 0 && (
        <p className="record-detail-label text-xs leading-5 [overflow-wrap:anywhere]">
          <bdi>{locations.join(" / ")}</bdi>
        </p>
      )}
    </>
  );
}

function SeedStageDetail({
  phase,
  label,
  detail,
}: {
  phase: OrderProductionPhase;
  label: string;
  detail?: OrderProductionSeedDetail;
}) {
  return (
    <div className="min-w-0 rounded-md bg-(--ui-panel) px-2 py-1">
      <p className="text-xs leading-5 font-bold">{label}</p>
      {detail && <StageFacts phase={phase} facts={detail} />}
    </div>
  );
}

function StageDetails({ stage }: { stage: OrderProductionStage }) {
  if (stage.seeds.length === 0) {
    return (
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-md bg-(--ui-panel) px-2 py-1">
        <p className="text-xs leading-5 font-semibold">پایه و پیوندک</p>
        <StageFacts phase={stage.phase} facts={stage} />
      </div>
    );
  }

  const unclassified = stage.seeds.find(({ seedType }) => seedType === null);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-1 @min-[17rem]:grid-cols-2">
      <SeedStageDetail
        phase={stage.phase}
        label="پایه"
        detail={stage.seeds.find(({ seedType }) => seedType === false)}
      />
      <SeedStageDetail
        phase={stage.phase}
        label="پیوندک"
        detail={stage.seeds.find(({ seedType }) => seedType === true)}
      />
      {unclassified && (
        <div className="col-span-full">
          <SeedStageDetail
            phase={stage.phase}
            label="نوع بذر نامشخص"
            detail={unclassified}
          />
        </div>
      )}
    </div>
  );
}

export default function OrderProductionHistory({
  orderId,
  className = "",
}: {
  orderId: number;
  className?: string;
}) {
  const heading = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const currentStage = useRef<HTMLLIElement>(null);
  const loadHistory = useCallback(async () => {
    const history = await getOrderProductionHistory(orderId);
    if (!history) throw new Error("Order no longer exists");
    return history;
  }, [orderId]);
  const { data, loading, error, refresh } = useRemoteList(loadHistory);

  useLayoutEffect(() => {
    const scroll = viewport.current;
    const stage = currentStage.current;
    if (
      loading ||
      !scroll ||
      !stage ||
      scroll.scrollHeight <= scroll.clientHeight
    )
      return;
    const max = scroll.scrollHeight - scroll.clientHeight;
    const target =
      stage.offsetTop + stage.offsetHeight + 10 - scroll.clientHeight;
    scroll.scrollTop = Math.min(max, Math.max(0, target));
  }, [data, loading]);

  return (
    <section
      aria-labelledby={heading}
      aria-busy={loading}
      className={
        "record-detail-section grid min-w-0 max-h-[32.25rem] grid-rows-[auto_minmax(0,1fr)] rounded-xl border lg:max-h-none " +
        className
      }
    >
      <h3
        id={heading}
        className="record-detail-section-title flex items-center gap-2.5 rounded-t-xl border-b px-3 py-2.5 text-sm font-bold sm:px-4"
      >
        <ApartmentOutlined
          aria-hidden="true"
          className="text-(--button-accent)"
        />
        مسیر تولید سفارش
      </h3>
      {loading ? (
        <p role="status" className="record-detail-label px-4 py-4 text-sm">
          در حال دریافت تاریخچه…
        </p>
      ) : error ? (
        <DataLoadError
          message="دریافت تاریخچه تولید انجام نشد."
          onRetry={() => void refresh()}
        />
      ) : data.length === 0 ? (
        <p className="record-detail-label px-4 py-4 text-sm">
          هنوز مرحله‌ای از تولید برای این سفارش ثبت نشده است.
        </p>
      ) : (
        <div
          ref={viewport}
          aria-label="مراحل تولید سفارش"
          tabIndex={0}
          className="relative flex max-h-[29.625rem] min-h-0 min-w-0 flex-col overflow-y-auto overscroll-contain px-3 py-2.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--button-accent)"
        >
          {!data.some((stage) => stage.current) && (
            <p className="record-detail-label mb-3 text-xs leading-5">
              مرحلهٔ فعلی مشخص نیست.
            </p>
          )}
          <ol className="grid min-h-max flex-1 gap-1.5 border-s border-(--ui-border) ps-2.5">
            {data.map((stage) => (
              <li
                key={stage.phase}
                ref={stage.current ? currentStage : undefined}
                aria-current={stage.current ? "step" : undefined}
                className={`relative grid min-w-0 content-center gap-1 rounded-lg border px-2 py-1.5 ${stage.current ? "border-(--button-accent)/40 bg-(--button-tint)" : "border-(--ui-border) bg-(--ui-muted-panel)"}`}
              >
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 -start-4 grid size-3 -translate-y-1/2 place-items-center"
                >
                  {stage.current && (
                    <span className="absolute size-full rounded-full bg-(--button-accent) opacity-60 motion-safe:animate-ping" />
                  )}
                  <span
                    className={`relative size-2 rounded-full ${stage.current ? "bg-(--button-accent)" : "bg-(--ui-muted-text)"}`}
                  />
                </span>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <h4 className="text-sm font-bold">
                    {phaseLabels[stage.phase]}
                  </h4>
                  {stage.current && (
                    <span className="rounded-full bg-(--ui-panel) px-2 py-0.5 text-xs font-bold text-(--button-accent)">
                      مرحله فعلی
                    </span>
                  )}
                </div>
                <StageDetails stage={stage} />
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
