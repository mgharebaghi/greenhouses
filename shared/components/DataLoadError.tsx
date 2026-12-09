"use client";

import GreenhouseButton from "./GreenhouseButton";

export default function DataLoadError({
  onRetry = () => window.location.reload(),
  message = "دریافت اطلاعات انجام نشد. لطفاً دوباره تلاش کنید.",
}: {
  onRetry?: () => void;
  message?: string;
}) {
  return (
    <div role="alert" className="p-6 space-y-4 text-center">
      <p>{message}</p>
      <GreenhouseButton
        text="تلاش دوباره"
        variant="primary"
        onClick={onRetry}
      />
    </div>
  );
}
