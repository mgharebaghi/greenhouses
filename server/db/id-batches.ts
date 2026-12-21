import "server-only";

// Leave room for the other SQL Server bind parameters in each query.
export function* idBatches(ids: readonly number[]) {
  const size = 1000;
  for (let i = 0; i < ids.length; i += size) yield ids.slice(i, i + size);
}

export async function readIdBatches<T>(
  ids: readonly number[],
  read: (batch: number[]) => Promise<T[]>,
) {
  const rows: T[] = [];
  for (const batch of idBatches(ids)) rows.push(...(await read(batch)));
  return rows;
}
