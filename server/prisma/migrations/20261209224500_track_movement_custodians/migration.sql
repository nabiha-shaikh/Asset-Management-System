ALTER TABLE "Movement"
ADD COLUMN "fromEmployeeId" TEXT,
ADD COLUMN "fromEmployeeName" TEXT,
ADD COLUMN "toEmployeeName" TEXT,
ADD COLUMN "custodianSnapshotCaptured" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Movement"
ADD CONSTRAINT "Movement_fromEmployeeId_fkey"
FOREIGN KEY ("fromEmployeeId") REFERENCES "Employee"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Movement_fromEmployeeId_idx" ON "Movement"("fromEmployeeId");

UPDATE "Movement" AS movement
SET "toEmployeeName" = employee."name"
FROM "Employee" AS employee
WHERE movement."toEmployeeId" = employee."id";
