export const dashboardTitles = {
  "/dashboard": "داشبورد",
  "/dashboard/people": "اشخاص",
  "/dashboard/suppliers": "تامین‌کنندگان",
  "/dashboard/greenhouse": "گلخانه‌ها",
  "/dashboard/plants": "انواع گیاه",
  "/dashboard/plantvarities": "واریته - رقم",
  "/dashboard/growthstages": "مراحل رشد",
  "/dashboard/tray-types": "انواع سینی",
  "/dashboard/rfid": "تگ‌های RFID",
  "/dashboard/warehouses": "انبارها",
  "/dashboard/nursery-rooms": "اتاق‌های ریکاوری",
  "/dashboard/seed-package": "بسته‌های بذر",
  "/dashboard/seed-warehousing": "انبارداری بذر",
  "/dashboard/orders": "ثبت سفارش",
  "/dashboard/seed-planting": "کاشت بذور پایه و پیوندک",
  "/dashboard/start-seedling-cycle": "رشد نشاء های پایه و پیوندک",
  "/dashboard/grafting": "پیوند زنی",
  "/dashboard/germination": "جوانه‌زنی",
  "/dashboard/cooling": "اتاق سرد",
  "/dashboard/healing": "گیرایی و سازگاری",
  "/dashboard/recoveryRoom": "اتاق ریکاوری",
} as const;

export type DashboardPath = keyof typeof dashboardTitles;

export function getDashboardTitle(path: string) {
  return Object.hasOwn(dashboardTitles, path)
    ? dashboardTitles[path as DashboardPath]
    : undefined;
}
