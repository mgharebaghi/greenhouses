export default function ActiveStatus({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${
        active
          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800"
          : "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400 border border-rose-200 dark:border-rose-800"
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ml-1.5 ${active ? "bg-emerald-500 animate-pulse" : "bg-rose-500"}`}
      ></span>
      {active ? "فعال" : "غیرفعال"}
    </span>
  );
}
