-- Run once on the intended SQL Server database during a maintenance window.
-- Does not rewrite or delete existing tags. Review any reported conflicts first.
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;
BEGIN TRANSACTION;
IF EXISTS (SELECT 1 FROM dbo.Tbl_RFID_Tags WITH (TABLOCKX,HOLDLOCK)
    WHERE RFIDTagCode IS NOT NULL
    GROUP BY UPPER(LTRIM(RTRIM(RFIDTagCode))) HAVING COUNT_BIG(*)>1)
    THROW 51000, 'Duplicate RFID codes. Review existing rows before indexing.', 1;
IF EXISTS (SELECT 1 FROM dbo.Tbl_RFID_Tags WHERE RFIDTagCode IS NOT NULL AND
    (RFIDTagCode COLLATE Latin1_General_100_BIN2 <> UPPER(RFIDTagCode)
     OR DATALENGTH(RFIDTagCode) <> DATALENGTH(LTRIM(RTRIM(RFIDTagCode)))))
    THROW 51001, 'Normalize existing RFID codes before indexing.', 1;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.Tbl_RFID_Tags')
    AND name=N'UX_Tbl_RFID_Tags_Code')
    CREATE UNIQUE NONCLUSTERED INDEX UX_Tbl_RFID_Tags_Code ON dbo.Tbl_RFID_Tags(RFIDTagCode)
    WHERE RFIDTagCode IS NOT NULL;
COMMIT;
EXEC sys.sp_helpindex N'dbo.Tbl_RFID_Tags';
