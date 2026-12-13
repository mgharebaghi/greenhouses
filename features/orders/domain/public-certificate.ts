export function publicSupplierLicense(license: string | null | undefined) {
  return license?.trim() || "ثبت نشده";
}
