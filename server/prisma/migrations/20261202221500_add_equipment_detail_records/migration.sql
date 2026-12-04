CREATE TABLE "EquipmentDetailRecord" (
    "id" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "encryptedData" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EquipmentDetailRecord_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EquipmentDetailRecord_section_createdAt_idx"
ON "EquipmentDetailRecord"("section", "createdAt");
