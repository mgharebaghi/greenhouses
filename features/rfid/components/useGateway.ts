"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Credentials = () => Promise<{ ticket: string; url: string | null }>;

export function useGateway(
  credentials: Credentials | null,
  role: "directory" | "browser",
  onMessage: (message: unknown) => void,
  onDisconnect: () => void,
) {
  const [connected, setConnected] = useState(false);
  const [offline, setOffline] = useState(false);
  const socket = useRef<WebSocket | null>(null);
  const handlers = useRef({ onMessage, onDisconnect });
  useEffect(() => {
    handlers.current = { onMessage, onDisconnect };
  }, [onMessage, onDisconnect]);

  useEffect(() => {
    setConnected(false);
    setOffline(false);
    if (!credentials) return;
    const getTicket = credentials;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let renewal: ReturnType<typeof setInterval> | undefined;
    let delay = 2000;
    function disconnected() {
      if (cancelled) return;
      setConnected(false);
      setOffline(true);
      handlers.current.onDisconnect();
      retry = setTimeout(() => void connect(), delay);
      delay = Math.min(delay * 2, 15000);
    }
    async function connect() {
      try {
        const { ticket, url } = await getTicket();
        if (cancelled) return;
        const ws = new WebSocket(url ?? "wss://" + location.host + "/ws/rfid");
        socket.current = ws;
        ws.onopen = () => {
          ws.send(JSON.stringify({ type: role, ticket }));
          renewal = setInterval(async () => {
            try {
              const next = await getTicket();
              if (ws.readyState === WebSocket.OPEN)
                ws.send(
                  JSON.stringify({ type: "refresh", ticket: next.ticket }),
                );
            } catch {
              ws.close();
            }
          }, 25000);
        };
        ws.onmessage = (event) => {
          if (cancelled || typeof event.data !== "string") return;
          let message: unknown;
          try {
            message = JSON.parse(event.data);
          } catch {
            return;
          }
          delay = 2000;
          setOffline(false);
          setConnected(true);
          handlers.current.onMessage(message);
        };
        ws.onclose = () => {
          clearInterval(renewal);
          if (socket.current === ws) socket.current = null;
          disconnected();
        };
      } catch {
        disconnected();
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
  }, [credentials, role]);

  const send = useCallback((message: object) => {
    if (socket.current?.readyState !== WebSocket.OPEN) return false;
    socket.current.send(JSON.stringify(message));
    return true;
  }, []);
  return { connected, offline, send };
}
