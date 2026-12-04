-- AlterTable
ALTER TABLE "Asset" ADD COLUMN     "laptopName" TEXT;

-- CreateTable
CREATE TABLE "AssetCredentials" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "encryptedData" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssetCredentials_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AssetCredentials_assetId_key" ON "AssetCredentials"("assetId");

-- AddForeignKey
ALTER TABLE "AssetCredentials" ADD CONSTRAINT "AssetCredentials_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
