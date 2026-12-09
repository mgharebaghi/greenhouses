import "server-only";

export const databaseUnavailableMessage =
  "ارتباط با پایگاه داده برقرار نشد. لطفاً کمی بعد دوباره تلاش کنید.";

export function isDatabaseUnavailable(error: unknown) {
  if (!(error instanceof Error)) return false;
  const code =
    "errorCode" in error && error.errorCode != null
      ? error.errorCode
      : "code" in error
        ? error.code
        : undefined;
  return (
    code === "P1001" ||
    code === "P1002" ||
    code === "P1017" ||
    code === "P2024" ||
    (error.name === "PrismaClientInitializationError" &&
      code == null &&
      error.message.includes("Can't reach database server"))
  );
}
