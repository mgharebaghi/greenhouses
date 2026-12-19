"use client";

import { useState } from "react";

/** Keep the modal payload mounted until Ant Design finishes its exit motion. */
export default function useModalSelection<T>() {
  const [state, setState] = useState<{ value: T; open: boolean } | null>(null);

  return {
    value: state?.value ?? null,
    open: state?.open ?? false,
    show: (value: T) => setState({ value, open: true }),
    close: () =>
      setState((current) =>
        current?.open ? { ...current, open: false } : current,
      ),
    afterClose: () => setState((current) => (current?.open ? current : null)),
  };
}
