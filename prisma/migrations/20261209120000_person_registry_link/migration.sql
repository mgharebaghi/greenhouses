-- Add the identity link on an existing greenhouse database. Older migrations
-- describe a different baseline and are not prerequisites for this SQL.
CREATE TABLE [dbo].[Tbl_PersonRegistryLink] (
    [RegistryPersonID] INT NOT NULL,
    [LegacyPersonID] INT NOT NULL,
    CONSTRAINT [PK_Tbl_PersonRegistryLink] PRIMARY KEY ([RegistryPersonID]),
    CONSTRAINT [UQ_Tbl_PersonRegistryLink_LegacyPersonID] UNIQUE ([LegacyPersonID]),
    CONSTRAINT [FK_Tbl_PersonRegistryLink_RegistryPerson] FOREIGN KEY ([RegistryPersonID])
        REFERENCES [dbo].[Tbl_People_Companies] ([ID]) ON DELETE CASCADE,
    CONSTRAINT [FK_Tbl_PersonRegistryLink_LegacyPerson] FOREIGN KEY ([LegacyPersonID])
        REFERENCES [dbo].[Tbl_People] ([ID])
);
