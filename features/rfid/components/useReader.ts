"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { scanTicket } from "../actions";
import { readerReady, type ReaderSelection } from "../domain/reader";
import { useGateway } from "./useGateway";

const initial = {
  online: false,
  ready: false,
  hidReady: false,
  busy: false,
  detail: "",
};
const messageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("state"),
    online: z.boolean(),
    ready: z.boolean(),
    hidReady: z.boolean().default(false),
    busy: z.boolean(),
    detail: z.string().optional(),
  }),
  z.object({ type: z.literal("started"), id: z.string() }),
  z.object({
    type: z.literal("tag"),
    id: z.string(),
    epc: z.string().regex(/^(?:[0-9A-F]{2}){1,50}$/),
    receipt: z.string().max(1024),
  }),
  z.object({ type: z.literal("error"), error: z.string() }),
]);

export function useReader(
  request: ReaderSelection | null,
  onRead: (epc: string, receipt: string) => void,
) {
  const [state, setState] = useState(initial);
  const [scanning, setScanning] = useState(false);
  const [issue, setIssue] = useState("");
  const active = useRef("");
  const requested = useRef(false);
  const getTicket = useCallback(() => {
    if (!request) throw Error("No selected RFID station");
    return scanTicket(request.station);
  }, [request]);

  useEffect(() => {
    active.current = "";
    requested.current = !!request;
    setState(initial);
    setScanning(!!request);
    setIssue("");
  }, [request]);

  const { send } = useGateway(
    request ? getTicket : null,
    "browser",
    (raw) => {
      const parsed = messageSchema.safeParse(raw);
      if (!parsed.success) return;
      const m = parsed.data;
      if (m.type === "state") {
        setState({ ...m, detail: m.detail ?? "" });
        if (requested.current) {
          requested.current = false;
          if (
            request &&
            readerReady(m, request.mode) &&
            !m.busy &&
            send({ type: "start", mode: request.mode })
          ) {
            active.current = "pending";
          } else {
            setScanning(false);
            setIssue(
              m.busy ? "ایستگاه مشغول است." : "دستگاه آمادهٔ خواندن نیست.",
            );
          }
        }
      } else if (m.type === "started" && active.current === "pending") {
        active.current = m.id;
      } else if (m.type === "tag" && active.current === m.id) {
        active.current = "";
        setScanning(false);
        setIssue("");
        onRead(m.epc, m.receipt);
      } else if (m.type === "error") {
        requested.current = false;
        active.current = "";
        setScanning(false);
        setIssue(
          m.error === "timeout"
            ? "در مهلت اسکن تگی پیدا نشد."
            : m.error === "busy"
              ? "ایستگاه در حال استفاده است."
              : "خواندن متوقف شد. اتصال دستگاه را بررسی کنید.",
        );
      }
    },
    () => {
      requested.current = false;
      active.current = "";
      setState(initial);
      setScanning(false);
      setIssue(
        "اتصال ایستگاه برقرار نشد یا قطع شد. دوباره دستگاه را انتخاب کنید.",
      );
    },
  );

  function stop() {
    requested.current = false;
    if (active.current) send({ type: "stop" });
    active.current = "";
    setScanning(false);
  }
  return { state, issue, scanning, stop };
}
