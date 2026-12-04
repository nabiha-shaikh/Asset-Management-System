CREATE TABLE "EquipmentDetailField" (
    "id" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EquipmentDetailField_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EquipmentDetailField_section_name_key"
ON "EquipmentDetailField"("section", "name");

CREATE UNIQUE INDEX "EquipmentDetailField_section_position_key"
ON "EquipmentDetailField"("section", "position");
