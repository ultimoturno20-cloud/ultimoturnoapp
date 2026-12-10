/** Proposed reset contract. Consumers must not expose an apply action before
 * implementing the transaction, backup receipt and stale-preview checks. */
export type AvailableStockResetBlocker = {
  code: "active_claim" | "automatic_import_enabled" | "reservation_mismatch"
    | "invalid_quantity" | "reseller_assignment" | "mault_intake_in_progress" | "reseller_pending_order";
  inventoryItemId?: string;
  message: string;
};

export type AvailableStockResetRow = {
  inventoryItemId: string;
  sku: string;
  name: string;
  expansion: string;
  cardNumber: string;
  quantityOnHand: number;
  quantityReserved: number;
  /** Independently reconciled against active reservations and pending orders. */
  protectedUnits: number;
  unitsToRemove: number;
  quantityOnHandAfter: number;
};

export type AvailableStockResetPreviewInput = {
  retireResellerAssignments?: boolean;
  /** Explicit opt-in. Only unpaid pending portal orders using this central
   * stock may be cancelled; direct/converted/paid orders remain unchanged. */
  cancelPendingResellerPortalOrders?: boolean;
};

export type AvailableStockResetPortalOrder = {
  id: string;
  resellerUserId: string;
  status: "pending";
  updatedAt: string;
  lines: Array<{ id: string; inventoryItemId: string; quantity: number }>;
};

export type AvailableStockResetPreview = {
  version: 1;
  businessId: string;
  scope: "central_active_inventory";
  previewId: string;
  /** Server-generated digest of the entire relevant snapshot, not just one page. */
  snapshotHash: string;
  generatedAt: string;
  expiresAt: string;
  /** Explicit choice, bound to this preview and backup. Never inferred by apply. */
  retireResellerAssignments?: boolean;
  resellerRetirement?: { assignments: number; resellers: number; units: number };
  cancelPendingResellerPortalOrders?: boolean;
  resellerPortalCancellation?: { orders: number; units: number; orderIds: string[] };
  totals: {
    items: number;
    itemsToChange: number;
    unitsOnHand: number;
    protectedUnits: number;
    unitsToRemove: number;
  };
  blockers: AvailableStockResetBlocker[];
  /** Full scope; a visual page never defines the reset scope. */
  rows: AvailableStockResetRow[];
};

/** The downloadable, private recovery artifact contains no customer details.
 * Products, variants and prices stay unchanged. Opted-in portal cancellations
 * retain their rows/lines and include their previous status here. */
export type AvailableStockResetBackup = {
  version: 1;
  preview: AvailableStockResetPreview;
  recoveryRows: Array<{
    inventoryItemId: string;
    quantityOnHandBefore: number;
    quantityReservedBefore: number;
    quantityOnHandAfter: number;
    updatedAtBefore: string;
  }>;
  resellerAssignmentsBefore?: Array<{
    assignmentId: string; resellerUserId: string; inventoryItemId: string;
    quantityAssigned: number; quantitySold: number; quantityReturned: number;
    unitsToRetire: number; updatedAt: string;
  }>;
  resellerPortalOrdersBefore?: AvailableStockResetPortalOrder[];
};

export type AvailableStockResetApplyInput = {
  previewId: string;
  snapshotHash: string;
  backupReceipt: string;
  requestId: string;
  confirmation: "REINICIAR STOCK DISPONIBLE";
};

export type AvailableStockResetReceipt = {
  requestId: string;
  previewId: string;
  snapshotHash: string;
  appliedAt: string;
  itemsChanged: number;
  unitsRemoved: number;
  protectedUnits: number;
  retiredResellerAssignments?: number;
  retiredResellerUnits?: number;
  cancelledResellerPortalOrders?: number;
};

/** This checks quantities only. It is not permission to apply a reset:
 * source reconciliation, ownership and global blockers are server concerns. */
export function availableStockResetQuantities(onHand: number, reserved: number, protectedUnits: number): {
  unitsToRemove: number;
  quantityOnHandAfter: number;
} {
  if (![onHand, reserved, protectedUnits].every(value => Number.isSafeInteger(value) && value >= 0)) {
    throw new Error("Cantidades invalidas: revisar el inventario antes del reinicio.");
  }
  if (reserved !== protectedUnits || onHand < reserved) {
    throw new Error("Las reservas no coinciden: conciliar las ordenes antes del reinicio.");
  }
  return { unitsToRemove: onHand - reserved, quantityOnHandAfter: reserved };
}
