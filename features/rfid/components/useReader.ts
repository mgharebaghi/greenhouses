"use client";
import { useEffect, useRef, useState } from "react";
import { scanTicket } from "../actions";
const initial = { online: false, ready: false, busy: false, detail: "" };
export function useReader(
  station: string,
  onRead: (epc: string, receipt: string) => void,
) {
  const [state, setState] = useState(initial),
    [scanning, setScanning] = useState(false),
    [issue, setIssue] = useState("");
  const socket = useRef<WebSocket | null>(null),
    active = useRef(""),
    callback = useRef(onRead);
  useEffect(() => {
    callback.current = onRead;
  }, [onRead]);
  useEffect(() => {
    let cancelled = false,
      retry: ReturnType<typeof setTimeout>,
      renewal: ReturnType<typeof setInterval>;
    setState(initial);
    setScanning(false);
    setIssue("");
    active.current = "";
    if (!station) return;
    async function connect() {
      try {
        const { ticket, url } = await scanTicket(station);
        if (cancelled) return;
        const ws = new WebSocket(url ?? "wss://" + location.host + "/ws/rfid");
        socket.current = ws;
        ws.onopen = () => {
          if (cancelled) return;
          renewal = setInterval(async () => {
            try {
              const next = await scanTicket(station);
              if (ws.readyState === 1)
                ws.send(
                  JSON.stringify({ type: "refresh", ticket: next.ticket }),
                );
            } catch {
              ws.close();
            }
          }, 30000);
          setIssue("");
          ws.send(JSON.stringify({ type: "browser", ticket }));
        };
        ws.onmessage = (e) => {
          if (cancelled) return;
          const m = JSON.parse(e.data);
          if (m.type === "state") {
            setState(m);
            return;
          }
          if (m.type === "started" && active.current === "pending")
            active.current = m.id;
          if (m.type === "tag" && active.current === m.id) {
            active.current = "";
            setScanning(false);
            setIssue("");
            callback.current(m.epc, m.receipt);
          }
          if (m.type === "error") {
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
        };
        ws.onclose = () => {
          clearInterval(renewal);
          if (cancelled) return;
          active.current = "";
          setState(initial);
          setScanning(false);
          setIssue("ارتباط با سرور قطع شد. تلاش برای اتصال مجدد…");
          retry = setTimeout(connect, 3000);
        };
      } catch {
        if (!cancelled) {
          setIssue("اتصال ایستگاه برقرار نشد.");
          // Reopening the form rechecks a rejected session or station.
        }
      }
    }
    void connect();
    return () => {
      cancelled = true;
      clearTimeout(retry);
      clearInterval(renewal);
      socket.current?.close();
      socket.current = null;
    };
  }, [station]);
  function toggle() {
    if (socket.current?.readyState !== 1) return;
    const stop = !!active.current;
    active.current = stop ? "" : "pending";
    setScanning(!stop);
    setIssue("");
    socket.current.send(JSON.stringify({ type: stop ? "stop" : "start" }));
  }
  return { state, scanning, issue, toggle };
}
