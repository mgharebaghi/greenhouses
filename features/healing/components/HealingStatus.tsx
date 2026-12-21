import { Tag } from "antd";
import clsx from "clsx";
import { statusLabels, type Status } from "../domain/operation";

const statusColors = {
  inside: "success",
  outside: "error",
  invalid: "warning",
  conflict: "warning",
  new: "default",
} satisfies Record<Status, string>;

export default function HealingStatus({ status }: { status: Status }) {
  return (
    <Tag
      color={statusColors[status]}
      className={clsx(
        "rounded-full! px-2.5! font-medium",
        status === "inside" &&
          "border-emerald-200! bg-emerald-100! text-emerald-700! dark:border-emerald-800! dark:bg-emerald-900/30! dark:text-emerald-400!",
      )}
    >
      {statusLabels[status]}
    </Tag>
  );
}
