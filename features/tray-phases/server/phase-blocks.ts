import "server-only";
import { Prisma } from "@/app/generated/prisma/client";
import { activeOrderTag } from "@/features/orders/server/rfid-policy";
import { readIdBatches } from "@/server/db/id-batches";
import { revalidatePath } from "next/cache";
import type { Timeline } from "../domain/timeline";
import { day } from "./queries";
import { phaseDetails, trayPhases, type TrayPhase } from "../domain/phase";

// Order + tray number retains identity after RFID replacement.
// All historical rows, including invalid rows, participate in classification.
const relatedAssignments = (batch: number[]) => Prisma.sql`
  WITH selected AS (
    SELECT ID, OrderId, TrayNo FROM Tbl_OrderTrayRFID WHERE ID IN (${Prisma.join(batch)})
  ), assignments AS (
    SELECT ID AS assignmentId, ID AS relatedId FROM selected
    UNION
    SELECT s.ID, a.ID
    FROM selected s JOIN Tbl_OrderTrayRFID a ON a.OrderId = s.OrderId AND a.TrayNo = s.TrayNo
  ), activeAllocations AS (
    SELECT a.assignmentId, COUNT(*) AS activeCount, MAX(r.ID) AS activeId
    FROM assignments a JOIN Tbl_OrderTrayRFID r ON r.ID = a.relatedId
    WHERE r.Status=${activeOrderTag.Status} AND r.UnassignedAt IS NULL
      AND r.AssignedAt IS NOT NULL AND r.OrderId>0 AND r.TrayNo>=0 AND r.RFID_Id>0
    GROUP BY a.assignmentId
  ), datedEntries AS (
    SELECT a.assignmentId, N'germination' AS phase, p.ID, p.InputDate, p.OutputDate,
      p.TechnicianID, CAST(NULL AS int) AS roomId, CAST(NULL AS nvarchar(100)) AS roomName, 1 AS validRoom
    FROM assignments a JOIN Tbl_GerminationPhase p ON p.Tray_RFID_ID=a.relatedId
    UNION ALL
    SELECT a.assignmentId, N'cooling', p.ID, p.InputDate, p.OutputDate,
      p.TechnicianID, NULL, NULL, 1
    FROM assignments a JOIN Tbl_CoolingPhase p ON p.Tray_RFID_ID=a.relatedId
    UNION ALL
    SELECT a.assignmentId, N'healing', p.ID, p.InputDate, p.OutputDate,
      p.TechnicianID, p.NurseryRoomID, r.NurseryRoomName, CASE WHEN r.ID IS NOT NULL THEN 1 ELSE 0 END
    FROM assignments a JOIN Tbl_HealingPhase p ON p.Tray_RFID_ID=a.relatedId
    LEFT JOIN Tbl_NurseryRoom r ON r.ID=p.NurseryRoomID
  )
`;

type TimelineRow = {
  assignmentId: number;
  phase: TrayPhase | null;
  firstEntry: Date | null;
  lastExit: Date | null;
  active: number;
  count: number;
  recordId: number | null;
  roomId: number | null;
  technicianId: number | null;
  roomName: string | null;
  activeCount: number;
  activeId: number | null;
  identityValid: number;
};
export async function findPhaseTimelines(
  db: Pick<Prisma.TransactionClient, "$queryRaw">,
  assignmentIds: readonly (number | null)[],
) {
  const ids = [...new Set(assignmentIds.filter((id) => id != null))].sort(
    (a, b) => a - b,
  );
  const rows = await readIdBatches(ids, (batch) =>
    db.$queryRaw<TimelineRow[]>(Prisma.sql`
      ${relatedAssignments(batch)}
      SELECT s.ID AS assignmentId, d.phase,
        MIN(CASE WHEN validRoom=1 AND (OutputDate IS NULL OR OutputDate>=InputDate) THEN InputDate END) AS firstEntry,
        MAX(CASE WHEN validRoom=1 AND OutputDate>=InputDate THEN OutputDate END) AS lastExit,
        MAX(CASE WHEN InputDate IS NOT NULL AND OutputDate IS NULL AND validRoom=1 THEN 1 ELSE 0 END) AS active,
        COUNT(d.ID) AS [count], MAX(d.ID) AS recordId,
        MAX(d.TechnicianID) AS technicianId, MAX(d.roomId) AS roomId, MAX(d.roomName) AS roomName,
        COALESCE(MAX(a.activeCount),0) AS activeCount, MAX(a.activeId) AS activeId,
        MAX(CASE WHEN s.OrderId>0 AND s.TrayNo>=0 THEN 1 ELSE 0 END) AS identityValid
      FROM selected s LEFT JOIN datedEntries d ON d.assignmentId=s.ID
      LEFT JOIN activeAllocations a ON a.assignmentId=s.ID
      GROUP BY s.ID,d.phase
    `),
  );
  const grouped = new Map<number, Timeline>();
  for (const row of rows) {
    const timeline = grouped.get(row.assignmentId) ?? {};
    timeline.activeAssignmentId = row.activeCount === 1 ? row.activeId : null;
    timeline.ambiguousIdentity = row.activeCount > 1 || !row.identityValid;
    if (row.phase && row.recordId !== null) {
      timeline[row.phase] = {
        firstEntry: day(row.firstEntry),
        lastExit: day(row.lastExit),
        active: Boolean(row.active),
        count: row.count,
        record: {
          id: row.recordId,
          input: day(row.firstEntry),
          output: day(row.lastExit),
          roomId: row.roomId,
          roomName: row.roomName,
          technicianId: row.technicianId,
        },
      };
    }
    grouped.set(row.assignmentId, timeline);
  }
  return grouped;
}
export function revalidateTrayPhases() {
  for (const phase of trayPhases) revalidatePath(phaseDetails(phase).path);
}
