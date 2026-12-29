CREATE TABLE "filmrail"."Account" (
  "id" TEXT PRIMARY KEY,
  "email" TEXT NOT NULL UNIQUE,
  "salt" BYTEA NOT NULL,
  "vault" BYTEA NOT NULL
);

-- Legacy records remain private until the local owner explicitly links them.
ALTER TABLE "filmrail"."Folder" ADD COLUMN "ownerId" TEXT REFERENCES "filmrail"."Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Folder_ownerId_idx" ON "filmrail"."Folder"("ownerId");
ALTER TABLE "filmrail"."Project" ADD COLUMN "ownerId" TEXT REFERENCES "filmrail"."Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Project_ownerId_idx" ON "filmrail"."Project"("ownerId");
ALTER TABLE "filmrail"."Asset" ADD COLUMN "ownerId" TEXT REFERENCES "filmrail"."Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Asset_ownerId_idx" ON "filmrail"."Asset"("ownerId");
