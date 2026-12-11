export type InventoryImage = {
  id: string;
  filename: string;
  blobUrl: string;
  searchTerm: string | null;
  tags: string[];
};

export type ImageInventorySummary = {
  totalImages: number;
  counts: Record<string, number>;
};

export type ImageInventoryPage = {
  images: InventoryImage[];
  hasNextPage: boolean;
};

export function normalizeImageKeyword(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}
