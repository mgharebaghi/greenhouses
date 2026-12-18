export type ReaderMode = "sdk" | "hid";

export type ReaderSelection = {
  station: string;
  name: string;
  mode: ReaderMode;
};

export const readerLabels: Record<ReaderMode, string> = {
  sdk: "خواندن سریال / شبکه",
  hid: "خواندن USB کیبوردی",
};

export function readerReady(
  device: { ready: boolean; hidReady?: boolean },
  mode: ReaderMode,
) {
  return mode === "hid" ? device.hidReady === true : device.ready;
}
