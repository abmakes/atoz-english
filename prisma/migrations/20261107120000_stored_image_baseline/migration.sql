-- Older databases provisioned this table outside migration history.
CREATE TABLE IF NOT EXISTS "StoredImage" (
    "id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "originalUrl" TEXT NOT NULL,
    "blobUrl" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "searchTerm" TEXT,
    "tags" TEXT[],
    "pixabayId" INTEGER,
    "pixabayUser" TEXT,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoredImage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "StoredImage_pixabayId_key" ON "StoredImage"("pixabayId");
CREATE INDEX IF NOT EXISTS "StoredImage_searchTerm_idx" ON "StoredImage"("searchTerm");
CREATE INDEX IF NOT EXISTS "StoredImage_tags_idx" ON "StoredImage"("tags");
CREATE INDEX IF NOT EXISTS "StoredImage_usageCount_idx" ON "StoredImage"("usageCount");
CREATE INDEX IF NOT EXISTS "StoredImage_pixabayId_idx" ON "StoredImage"("pixabayId");
