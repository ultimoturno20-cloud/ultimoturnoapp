/** Manual intake only. Mault supplies copies; UltimoTurno supplies sale prices.
 * Contract first: these types do not enable stock or price writes on their own. */
export type MaultPricedIntakePreviewInput = { copyIds: string[] };

export type MaultIntakeSalePrice = {
  source: "coolstuff" | "tcgplayer" | "pricecharting";
  referenceUsd: number;
  exchangeRateArs: number;
  priceArs: number;
  priceUsd: number;
};

export type MaultPricedIntakeLine = {
  copyId: string;
  fingerprint: string;
  name: string;
  expansion: string;
  number: string;
  language: string;
  condition: string;
  finish: string;
  /** null means a new inventory item, not a missing requirement to import. */
  inventoryItemId: string | null;
  action: "create" | "increase" | "blocked";
  quantityBefore: number | null;
  quantityAfter: number | null;
  /** Produced by UT's existing pricing rules, never read from Mault/client. */
  salePrice: MaultIntakeSalePrice | null;
  reasons: string[];
};

export type MaultPricedIntakePreview = {
  previewId: string;
  generatedAt: string;
  expiresAt: string;
  snapshotHash: string;
  canApply: boolean;
  lines: MaultPricedIntakeLine[];
};

/** Server loads copy IDs, identity and quote from the actor/business-bound
 * preview. Client-submitted prices or unbound inventory IDs are not accepted. */
export type MaultPricedIntakeApplyInput = {
  previewId: string;
  snapshotHash: string;
  requestId: string;
};

export type MaultPricedIntakeReceipt = {
  requestId: string;
  previewId: string;
  imported: number;
  repeated: number;
  /** One entry per item with newly added units (quantityAdded > 0).
   * A new request with repeated-only copies returns []; retrying the SAME
   * requestId returns its original receipt/quoted prices, not live prices. */
  pricedItems: Array<{
    inventoryItemId: string;
    quantityAdded: number;
    salePrice: MaultIntakeSalePrice;
  }>;
};
