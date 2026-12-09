import "server-only";

export const transactionFields = {
  ID: true,
  SeedPackageID: true,
  WarehouseID: true,
  TransactionType: true,
  PackageQuantity: true,
  TransactionDate: true,
  DestinationType: true,
  RecordedBy: true,
} as const;
