-- AlterTable
ALTER TABLE "parties" ADD COLUMN "address" TEXT;

-- CreateTable
CREATE TABLE "dispatch_addresses" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "address_line_1" TEXT NOT NULL,
    "address_line_2" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "updated_at" DATETIME NOT NULL,
    "updated_by" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1
);
