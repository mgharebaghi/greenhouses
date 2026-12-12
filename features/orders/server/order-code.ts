import "server-only";

import type { Prisma } from "@/app/generated/prisma";
import { FeatureUnavailableError } from "@/server/actions/feature-unavailable";

const MAX_ORDER_NUMBER = 99_999_999; // OrderCode is NVARCHAR(10): O- plus up to eight digits.

// On save, the existing row/range locks are held until the insert commits.
// On preview, this is only a SELECT: it changes no rows and reserves no code.
export async function nextOrderCode(
  db: Pick<Prisma.TransactionClient, "$queryRaw">,
) {
  const [current] = await db.$queryRaw<{ lastNumber: number | null }[]>`
    SELECT MAX(TRY_CONVERT(int, [suffix].[digits])) AS [lastNumber]
    FROM [dbo].[Tbl_Orders] AS [orders] WITH (UPDLOCK, HOLDLOCK)
    CROSS APPLY (VALUES (UPPER(LTRIM(RTRIM([orders].[OrderCode]))))) AS [code]([value])
    CROSS APPLY (VALUES (
      CASE
        WHEN LEFT([code].[value], 4) = N'ORD-' THEN SUBSTRING([code].[value], 5, 9)
        WHEN LEFT([code].[value], 2) = N'O-' THEN SUBSTRING([code].[value], 3, 9)
        WHEN LEFT([code].[value], 1) = N'O' THEN SUBSTRING([code].[value], 2, 9)
        ELSE [code].[value]
      END
    )) AS [suffix]([digits])
    WHERE LEN([suffix].[digits]) BETWEEN 1 AND 9
      AND [suffix].[digits] COLLATE Latin1_General_100_BIN2 NOT LIKE N'%[^0-9]%'
  `;
  const number = (current?.lastNumber ?? 0) + 1;
  if (number > MAX_ORDER_NUMBER) {
    throw new FeatureUnavailableError(
      "ظرفیت شماره‌های خودکار سفارش پر شده است.",
    );
  }
  return `O-${String(number).padStart(4, "0")}`;
}
