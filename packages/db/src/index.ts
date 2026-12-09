export { getPendingOrderLabels } from "./pending-order-labels.js";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import { guardMaultPriceReferences } from "./mault-price-references.js";
import { createRequire } from "node:module";
import type { PGlite } from "@electric-sql/pglite";
import { parse } from "csv-parse/sync";
import { masterSet151Contents, masterSet151ImageUrl } from "./folder-templates.js";
import { classifyCard, isCardType, type CardType, type CardClassification } from "./card-types.js";
export type { CardType, CardClassification } from "./card-types.js";
export { createResellerStockRequestBatch, assignResellerStockBatch, resolveResellerStockRequestBatch } from "./reseller-batches.js";
export type { ResellerBatchInput, ResellerResolutionBatchInput, ResellerBatchResult } from "./reseller-batches.js";
export { listStoreCatalog, setStorefrontPublication } from "./storefront.js";
export { getStoreSettings, saveStoreSettings, createStoreOrder, expireStoreOrders } from "./store-checkout.js";
export { listOperationalHistory } from "./operational-history.js";
export { listLotQuotes, getLotQuote, saveLotQuote } from "./lot-quotes.js";
export { getMaultConnection, saveMaultConnection, claimMaultLease, releaseMaultLease, stageMaultPage, listMaultCopies,
  recordMaultResolution, maultPolicyReasons, applyMaultCopies, previewMaultSample, saveMaultCopyImage, requireMaultAdmin, listMaultQueue, refreshMaultPriceReferences } from "./mault-intake.js";
export type { MaultConnection } from "./mault-intake.js";
export { searchInventoryIntakeCandidates } from "./inventory-intake-search.js";
import { guardStoreOrder } from "./store-checkout.js";
import { type ClosedClaimExport, formatClaimLabelCard, allocateClaimBuyerUnits, normalizeClaimBuyerKey } from "@ultimoturno/domain";
import { normalizeMobileIntakeQuery, type MobileIntakePage, type MobileInventoryEntry } from "@ultimoturno/domain";
export type { MobileInventoryEntry } from "@ultimoturno/domain";

const minimumSalePriceArs = 800;

export type InventoryFolderValue = {
  totalCards: number;
  missingPrices: number;
  valueUsd: number;
  valueArs: number;
  updatedAt: string;
};

export type InventoryFolderEntry = {
  cardType?: CardType;
  id: string;
  priceChartingId: string;
  name: string;
  expansion: string;
  number: string;
  finish: string;
  quantity: number;
  priceUsd: number | null;
  imageUrl: string;
  imageFallbackUrl?: string;
  updatedAt: string;
};

export type DatabaseCheck = {
  table: string;
  count: number;
};

export type DbStockRow = {
  storefrontPublished?: boolean;
  cardType?: CardType;
  cardTypeSource?: CardClassification["cardTypeSource"];
  cardTypeOverride?: CardType | null;
  itemKind?: "standard" | "folder";
  folder?: InventoryFolderValue;
  purchaseCost: number | null;
  purchaseCurrency: string;
  id: string;
  businessId: string;
  ownerUserId: string;
  ownerName: string;
  sku: string;
  location: string;
  intakeBatch: string;
  inventoryStatus: string;
  tags: string;
  quantityOnHand: number;
  quantityReserved: number;
  quantityAssigned: number;
  freeQuantity: number;
  active: boolean;
  priceArs: number;
  priceUsd: number | null;
  priceReferences: {
    sale: { ars: number; usd: number | null };
    priceCharting: { usd: number | null; priceChartingId: string; url: string };
    tcgplayer: {
      usd: number | null;
      productId: string;
      url: string;
      subTypeName: string;
      lowPriceUsd: number | null;
      midPriceUsd: number | null;
      highPriceUsd: number | null;
      marketPriceUsd: number | null;
      directLowPriceUsd: number | null;
    };
    coolstuff: { usd: number | null; url: string };
  };
  lastPurchaseArs: number | null;
  lastPurchaseAt?: string;
  availableQuantity: number;
  product: {
    id: string;
    businessId: string;
    name: string;
    expansion: string;
    number?: string;
    imageUrl?: string;
    identifiers: Array<{ source: string; externalId: string; url?: string }>;
  };
  variant: {
    id: string;
    productId: string;
    language: string;
    condition: string;
    finish: string;
    gradingCompany?: string;
    grade?: string;
    gradingCert?: string;
  };
};

export type DbStockSummary = {
  totalSkus: number;
  totalUnits: number;
  reservedUnits: number;
  availableUnits: number;
  stockValueArs: number;
  collectionUnits: number;
  collectionValueArs: number;
  totalValueArs: number;
};

export type InventoryPriceRepairScope = "floor" | "all" | "opportunities";

export type InventoryPriceRepairCandidate = {
  inventoryItemId: string;
  sku: string;
  name: string;
  expansion: string;
  number: string;
  imageUrl: string;
  currentArs: number;
  currentUsd: number | null;
  referenceUsd: number;
  referenceSource: "pricecharting" | "tcgplayer" | "coolstuff";
  referenceLabel: string;
  suggestedArs: number;
  suggestedUsd: number;
  differenceArs: number;
};

export type InventoryPriceRepairPreview = {
  scope: InventoryPriceRepairScope;
  blueRateSell: number;
  totalStockItems: number;
  totalCandidates: number;
  withoutReference: number;
  increases: number;
  decreases: number;
  totalDifferenceArs: number;
  priceChartingCandidates: number;
  tcgplayerCandidates: number;
  coolstuffCandidates: number;
  candidates: InventoryPriceRepairCandidate[];
};

export type DbMovementRow = {
  id: string;
  businessId: string;
  inventoryItemId: string;
  type: string;
  quantityDelta: number;
  unitCostUsd?: number;
  note?: string;
  createdAt: string;
  itemName?: string;
  sku?: string;
};

export type DbImportRunRow = {
  id: string;
  businessId: string;
  source: string;
  status: string;
  fileName: string;
  totalRows: number;
  reviewRows: number;
  appliedRows: number;
  createdAt: string;
  note?: string;
};

export type DbImportReviewRow = {
  id: string;
  importId: string;
  rowNumber: number;
  status: string;
  rawPayload: Record<string, unknown>;
  reviewReason: string;
  matchedInventoryItemId?: string;
};

export type MobileInventoryInput = {
  helperName?: string;
  matchType?: "inventory" | "card_index" | "manual";
  inventoryItemId?: string;
  priceChartingId?: string;
  sku?: string;
  name?: string;
  expansion?: string;
  number?: string;
  language?: string;
  condition?: string;
  finish?: string;
  gradingCompany?: string;
  grade?: string;
  location?: string;
  intakeBatch?: string;
  quantityOnHand?: number;
  priceArs?: number;
  priceUsd?: number | null;
  imageUrl?: string;
  notes?: string;
};

export type DbReservationRow = {
  id: string;
  inventoryItemId: string;
  quantity: number;
  status: string;
  channel: string;
  externalCartId?: string;
  expiresAt?: string;
  createdAt: string;
};

export const migrationFiles = ["0001_initial_stock_readonly.sql", "0002_operational_inventory.sql", "0003_operational_commerce.sql", "0004_pricecharting_cache.sql", "0005_pricecharting_image_cache.sql", "0006_claims.sql", "0007_pricecharting_image_url_found.sql", "0008_card_index.sql", "0009_card_index_review.sql", "0010_claim_sessions_allow_reused_names.sql", "0011_claim_sections.sql", "0012_claim_card_quantity.sql", "0013_order_packing_payments.sql", "0014_claim_order_payment_due.sql", "0015_sale_delivered_status.sql", "0016_sales_usd_lines.sql", "0017_sale_notes.sql", "0018_sale_message_sent.sql", "0019_card_variant_grading.sql", "0020_card_variant_grading_cert.sql", "0021_inventory_intake_control.sql", "0022_tcgplayer_price_cache.sql", "0023_mobile_inventory_staging.sql", "0024_inventory_item_tags.sql", "0025_inventory_intake_safety.sql", "0026_order_boards.sql", "0027_language_groups.sql", "0028_refine_language_groups.sql", "0029_recalculate_language_groups.sql", "0030_unified_catalog_cards.sql", "0031_claim_stock_lifecycle.sql", "0032_reseller_consignment.sql", "0033_reseller_orders.sql", "0034_reseller_order_workflow.sql", "0035_tcgplayer_price_fallback.sql", "0036_claim_planner.sql", "0037_fast_catalog_search.sql", "0038_coolstuff_price_cache.sql", "0039_catalog_search_number_index.sql", "0040_reuse_catalog_stock_images.sql", "0041_stock_read_indexes.sql", "0042_stock_read_snapshots.sql", "0043_compress_stock_snapshots.sql", "0044_inventory_ownership.sql", "0045_external_identifiers_per_product.sql", "0046_reseller_stock_requests.sql", "0047_reseller_credit_limits.sql", "0048_finish_from_name.sql", "0049_sales_reseller_assignment.sql", "0050_login_attempts.sql", "0051_price_history.sql", "0052_default_payment_due.sql", "0053_sale_amount_paid_usd.sql", "0056_inventory_folders.sql", "0057_inventory_card_type.sql", "0058_reseller_batches.sql", "0059_tournaments.sql", "0060_tournament_space.sql", "0061_storefront_catalog.sql", "0062_store_checkout.sql"];
export const seedFiles = ["0001_demo_seed.sql", "0002_extended_demo_seed.sql"];

migrationFiles.push("0063_lot_quotes.sql");
migrationFiles.push("0064_mault_intake.sql");
migrationFiles.push("0065_mault_price_references.sql");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(__dirname, "..");
const demoBusinessId = "11111111-1111-4111-8111-111111111111";
const localBusinessName = "UltimoTurno";
const localBusinessSlug = "ultimoturno";
const require = createRequire(import.meta.url);
const databaseDrivers = new WeakMap<object, "pglite" | "postgres">();

type QueryLikeResult<T> = { rows: T[] };
type PgClientLike = {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryLikeResult<T>>;
  release?: () => void;
};
type PgPoolLike = PgClientLike & {
  connect(): Promise<PgClientLike>;
  end(): Promise<void>;
};
type PgModule = {
  Pool: new (config: Record<string, unknown>) => PgPoolLike;
  types?: { setTypeParser: (oid: number, parser: (value: string) => string) => void };
};
const pgModule = require("pg") as PgModule;

class PostgresOperationalDatabase {
  private readonly pool: PgPoolLike;

  constructor(options: { databaseUrl: string; ssl?: boolean; poolMax?: number }) {
    const { Pool, types } = pgModule;
    types?.setTypeParser(1082, (value) => value); // date
    types?.setTypeParser(1114, (value) => value); // timestamp
    types?.setTypeParser(1184, (value) => value); // timestamptz
    this.pool = new Pool({
      connectionString: options.databaseUrl,
      max: options.poolMax || 10,
      idleTimeoutMillis: 1000,
      connectionTimeoutMillis: 10000,
      maxUses: 100,
      ssl: options.ssl ? { rejectUnauthorized: false } : undefined
    });
    databaseDrivers.set(this, "postgres");
  }

  async query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryLikeResult<T>> {
    return this.pool.query<T>(sql, params);
  }

  async exec(sql: string): Promise<void> {
    const command = sql.trim().replace(/;+$/, "").toLowerCase();
    // A manual transaction on the shared pool would capture queries from concurrent requests.
    if (["begin", "commit", "rollback"].includes(command)) throw new Error("Usa db.transaction() o inventoryTransaction() para transacciones.");
    await this.query(sql);
  }

  async transaction<T>(work: (connection: PGlite) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    const connection = {
      query: <Row = Record<string, unknown>>(sql: string, params?: unknown[]) => client.query<Row>(sql, params),
      exec: async (sql: string) => { await client.query(sql); }
    } as unknown as PGlite;
    databaseDrivers.set(connection, "postgres");
    await client.query("begin");
    try {
      const result = await work(connection);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release?.();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

function markDatabaseDriver<T extends object>(db: T, driver: "pglite" | "postgres"): T {
  databaseDrivers.set(db, driver);
  return db;
}

export function getOperationalDatabaseDriver(db: PGlite): "pglite" | "postgres" {
  return databaseDrivers.get(db) || "pglite";
}

async function readSql(relativePath: string): Promise<string> {
  return readFile(path.join(packageRoot, relativePath), "utf8");
}

export async function createDemoDatabase(): Promise<PGlite> {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = markDatabaseDriver(new PGlite(), "pglite");
  for (const file of migrationFiles) {
    await db.exec(await readSql(`migrations/${file}`));
  }
  for (const file of seedFiles) {
    await db.exec(await readSql(`seeds/${file}`));
  }
  return db;
}

export type OperationalDatabaseOptions = {
  dataDir?: string;
  databaseUrl?: string;
  driver?: "pglite" | "postgres";
  ssl?: boolean;
  poolMax?: number;
  adminEmail?: string;
  adminPassword?: string;
  adminName?: string;
};

export async function checkPostgresConnection(options: Pick<OperationalDatabaseOptions, "databaseUrl" | "ssl" | "poolMax">): Promise<void> {
  const databaseUrl = String(options.databaseUrl || "").trim();
  if (!databaseUrl) throw new Error("DATABASE_URL es obligatorio para revisar PostgreSQL.");
  const { Pool } = pgModule;
  const pool = new Pool({
    connectionString: databaseUrl,
    max: options.poolMax || 1,
    ssl: options.ssl ? { rejectUnauthorized: false } : undefined
  });
  try {
    await pool.query("select 1");
  } finally {
    await pool.end();
  }
}

export type AuthenticatedUser = {
  id: string;
  businessId: string;
  displayName: string;
  email: string;
  roles?: string[];
};

export type AuthenticatedUserContext = AuthenticatedUser & { roles: string[] };

export type ManagedUser = {
  id: string;
  displayName: string;
  email: string;
  active: boolean;
  roles: string[];
  lastLoginAt?: string;
  createdAt: string;
};

type ResellerInventoryMetadata = {
  cardType?: CardType;
  itemKind?: "standard" | "folder";
  language?: string;
  condition?: string;
  finish?: string;
  tags?: string;
  imageFallbackUrl?: string;
};

export type ResellerAssignment = ResellerInventoryMetadata & {
  inventoryItemId: string;
  sku: string;
  name: string;
  expansion: string;
  number: string;
  imageUrl: string;
  assigned: number;
  sold: number;
  returned: number;
  remaining: number;
  stockAvailable: number;
  sellable: number;
  priceArs: number;
};

export type ResellerSale = {
  id: string;
  resellerUserId: string;
  resellerName: string;
  customerName: string;
  status: "confirmed" | "cancelled";
  grossTotalArs: number;
  commissionPercent: number;
  commissionArs: number;
  netDueArs: number;
  notes: string;
  soldAt: string;
  lines: Array<{ inventoryItemId: string; sku: string; name: string; quantity: number; unitPriceArs: number; lineTotalArs: number }>;
};

export type ResellerOrder = {
  id: string;
  resellerUserId: string;
  customerName: string;
  status: "pending" | "converted" | "cancelled";
  fulfillmentStatus: "to_pack" | "to_deliver" | "delivered";
  paymentStatus: "pending" | "paid";
  totalArs: number;
  notes: string;
  convertedSaleId: string;
  packedAt?: string;
  deliveredAt?: string;
  paidAt?: string;
  createdAt: string;
  lines: Array<{ inventoryItemId: string; sku: string; name: string; quantity: number; unitPriceArs: number; lineTotalArs: number }>;
};

export type ResellerGlobalStockItem = ResellerInventoryMetadata & {
  inventoryItemId: string;
  sku: string;
  name: string;
  expansion: string;
  number: string;
  imageUrl: string;
  language: string;
  condition: string;
  finish: string;
  tags: string;
  availableQuantity: number;
  priceArs: number;
  priceUsd: number | null;
};

export type ResellerStockRequest = {
  id: string;
  resellerUserId: string;
  inventoryItemId: string;
  sku: string;
  name: string;
  expansion: string;
  number: string;
  imageUrl: string;
  language: string;
  condition: string;
  finish: string;
  quantityRequested: number;
  availableQuantity: number;
  priceArsSnapshot: number;
  currentPriceArs: number;
  createdAt: string;
};

export type ResellerDashboard = {
  reseller: { userId: string; displayName: string; email: string; phone: string; notes: string; active: boolean; commissionPercent: number; creditLimitArs: number | null };
  assignments: ResellerAssignment[];
  globalStock: ResellerGlobalStockItem[];
  stockRequests: ResellerStockRequest[];
  orders: ResellerOrder[];
  sales: ResellerSale[];
  settlements: Array<{ id: string; amountArs: number; note: string; settledAt: string }>;
  summary: { assignedUnits: number; remainingUnits: number; sellableUnits: number; assignedValueArs: number; pendingRequestValueArs: number; availableCreditArs: number | null; grossSalesArs: number; commissionArs: number; netDueArs: number; settledArs: number; outstandingArs: number };
};

export type UpsertInventoryInput = {
  cardTypeOverride?: CardType | "" | null;
  itemKind?: "standard" | "folder";
  ownerUserId?: string;
  productId?: string;
  variantId?: string;
  mobileEntryId?: string;
  purchaseCost?: number | null;
  purchaseCurrency?: string;
  sku?: string;
  name: string;
  expansion: string;
  number?: string;
  imageUrl?: string;
  priceChartingId?: string;
  priceChartingUrl?: string;
  monPriceId?: string;
  language: string;
  condition: string;
  finish: string;
  gradingCompany?: string;
  grade?: string;
  gradingCert?: string;
  location?: string;
  intakeBatch?: string;
  inventoryStatus?: string;
  tags?: string;
  quantityOnHand: number;
  quantityReserved?: number;
  priceArs?: number;
  priceUsd?: number | null;
  notes?: string;
  stockMovementNote?: string;
  stockMovementReferenceType?: string;
};

export type InventoryAdjustmentInput = {
  inventoryItemId: string;
  quantityDelta: number;
  note: string;
  unitCostArs?: number;
  unitCostUsd?: number;
};

export type ExampleInventoryResult = {
  created: number;
  skipped: number;
};

export type InventoryResetResult = {
  touchedSkus: number;
  unitsCleared: number;
  reservationsCleared: number;
};

export type SnapshotPreviewRow = UpsertInventoryInput & {
  rowNumber: number;
  action: "create" | "update" | "review" | "invalid";
  warnings: string[];
  existingSku?: string;
  translatedName?: string;
  candidates: Array<{
    inventoryItemId: string;
    sku: string;
    name: string;
    expansion: string;
    number?: string;
    language: string;
    condition: string;
    gradingCompany?: string;
    grade?: string;
    gradingCert?: string;
    imageUrl?: string;
    confidence: number;
    reasons: string[];
  }>;
  priceChartingCandidates: Array<{
    priceChartingId: string;
    canonicalUrl: string;
    productName: string;
    expansionName: string;
    cardNumber: string;
    loosePriceUsd: number | null;
    imageUrl?: string;
    confidence: number;
    reasons: string[];
  }>;
};

export type CommerceLineInput = {
  inventoryItemId: string;
  quantity: number;
  unitPriceArs: number;
};

export const DEFAULT_PAYMENT_DUE_DAYS = 7;
const ARGENTINA_TZ = "America/Argentina/Buenos_Aires";

export function calendarDateInArgentina(at = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ARGENTINA_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

export function addCalendarDays(isoDate: string, days: number): string {
  const parts = isoDate.split('-').map(Number);
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days)).toISOString().slice(0, 10);
}

export function defaultPaymentDueDate(from = new Date(), days = DEFAULT_PAYMENT_DUE_DAYS): string {
  return addCalendarDays(calendarDateInArgentina(from), days);
}

export function toIsoDate(value: unknown): string | undefined {
  if (value == null || value === "") return undefined;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const match = String(value).match(/^([0-9]{4}-[0-9]{2}-[0-9]{2})/);
  return match ? match[1] : undefined;
}

function resolvePaymentDueAt(input?: string | null): string {
  return String(input || "").trim() || defaultPaymentDueDate();
}

export type CreateSaleInput = {
  customerName: string;
  saleType: "sale" | "reservation";
  channel: string;
  lines: CommerceLineInput[];
  paymentDueAt?: string;
};

export type UpdateReservationSaleLinesInput = {
  lines: Array<{
    saleItemId?: string;
    inventoryItemId?: string;
    quantity: number;
    priceCurrency: "ARS" | "USD" | "FREE";
    unitPriceArs?: number;
    unitPriceUsd?: number;
  }>;
};

export type SaleRecord = {
  id: string;
  createdByUserId: string;
  customerName: string;
  saleType: "sale" | "reservation";
  status: "pending" | "packed" | "paid" | "delivered" | "cancelled";
  channel: string;
  totalArs: number;
  totalUsd: number;
  amountPaidArs: number;
  amountPaidUsd: number;
  paymentDueAt?: string;
  internalNote: string;
  webOrder?: { reference: string; email: string; phone: string; fulfillment: string; address: string; expiresAt: string; expired: boolean };
  messageSentAt?: string;
  createdAt: string;
  completedAt?: string;
  assignedResellerUserId?: string;
  assignedResellerName?: string;
  assignedResellerAt?: string;
  lines: Array<CommerceLineInput & { name: string; sku: string; imageUrl: string; unitPriceUsd: number; lineTotalArs: number; lineTotalUsd: number; priceCurrency: "ARS" | "USD" | "FREE"; packed: boolean; packedAt?: string; saleItemId: string }>;
};

export type CreatePurchaseInput = {
  sellerName: string;
  note?: string;
  lines: Array<{
    inventoryItemId?: string;
    priceChartingId?: string;
    quantity: number;
    unitCostArs: number;
  }>;
};

export type PurchaseRecord = {
  id: string;
  sellerName: string;
  status: "received" | "cancelled";
  totalArs: number;
  note: string;
  createdAt: string;
  lines: Array<{ inventoryItemId: string; quantity: number; unitCostArs: number; lineTotalArs: number; name: string; sku: string }>;
};

export type ClaimSession = {
  id: string;
  name: string;
  status: "open" | "closed" | "archived";
  sourceNote: string;
  paymentDueAt?: string;
  createdAt: string;
  closedAt?: string;
  closedSaleIds: string[];
};

export type ClaimCard = {
  id: string;
  claimId: string;
  sectionId: string;
  priceChartingId: string;
  canonicalUrl: string;
  productName: string;
  expansionName: string;
  cardNumber: string;
  imageUrl: string;
  pcPriceUsd: number | null;
  suggestedArs: number;
  finalPriceArs: number;
  finalPriceUsd: number;
  finalName: string;
  buyer: string;
  quantity: number;
  tags: string;
  status: "draft" | "ready" | "sold" | "ignored";
  gridBatch: string;
  sortOrder: number;
};

export type ClaimSection = {
  id: string;
  claimId: string;
  name: string;
  sortOrder: number;
  createdAt: string;
};

export type ClaimFree = {
  id: string;
  claimId: string;
  buyer: string;
  finalName: string;
  productName: string;
  expansionName: string;
  quantity: number;
  priceChartingId: string;
  canonicalUrl: string;
  tags: string;
  notes: string;
};

export type ClaimSummary = {
  cards: number;
  cardsWithBuyer: number;
  buyers: number;
  missingPrices: number;
  missingImages: number;
  totalArs: number;
  totalUsd: number;
  claimTotalArs: number;
  claimTotalUsd: number;
  frees: number;
};

export type ClaimsWorkspace = {
  activeClaim: ClaimSession | null;
  sections: ClaimSection[];
  cards: ClaimCard[];
  frees: ClaimFree[];
  history: Array<ClaimSession & { cards: number; buyers: number; totalArs: number; totalUsd: number }>;
  summary: ClaimSummary;
};

export type ClaimPlanItem = {
  id: string;
  planId: string;
  inventoryItemId: string;
  sku: string;
  productName: string;
  expansionName: string;
  cardNumber: string;
  imageUrl: string;
  language: string;
  condition: string;
  finish: string;
  availableQuantity: number;
  quantity: number;
  sectionName: string;
  finalPriceArs: number;
  tags: string;
  aiReason: string;
  sortOrder: number;
};

export type ClaimPlan = {
  id: string;
  name: string;
  status: "draft" | "published" | "archived";
  targetDate: string;
  aiPrompt: string;
  publishedClaimId: string;
  createdAt: string;
  updatedAt: string;
  items: ClaimPlanItem[];
};

export type ClaimPlanItemInput = {
  inventoryItemId: string;
  quantity?: number;
  sectionName?: string;
  finalPriceArs?: number;
  tags?: string;
  aiReason?: string;
};

export type ClaimPriceRefreshResult = {
  workspace: ClaimsWorkspace;
  updated: number;
  unchanged: number;
  missing: number;
};

export type ClaimOrderPreviewLine = {
  kind: "card" | "free";
  claimCardId: string;
  claimFreeId: string;
  displayName: string;
  productName: string;
  expansionName: string;
  cardNumber?: string;
  priceChartingId: string;
  quantity: number;
  unitPriceArs: number;
  unitPriceUsd: number;
  lineTotalArs: number;
  lineTotalUsd: number;
  tags: string;
  sourceReference: string;
};

export type ClaimOrderPreviewBuyer = {
  buyer: string;
  totalArs: number;
  totalUsd: number;
  units: number;
  lines: ClaimOrderPreviewLine[];
};

export type ClaimOrderPreviewIssue = {
  message: string;
  claimCardId: string;
  claimFreeId: string;
  displayName: string;
  buyer: string;
  quantity: number;
};

export type ClaimOrderPreview = {
  claimId: string;
  claimName: string;
  issues: ClaimOrderPreviewIssue[];
  buyers: ClaimOrderPreviewBuyer[];
  totals: {
    buyers: number;
    lines: number;
    units: number;
    totalArs: number;
    totalUsd: number;
  };
};

export type ClaimCreateInput = {
  name?: string;
  sourceNote?: string;
  paymentDueAt?: string;
};

export type ClaimCardPatchInput = {
  sectionId?: string;
  finalPriceArs?: number;
  finalPriceUsd?: number;
  finalName?: string;
  imageUrl?: string;
  buyer?: string;
  quantity?: number;
  tags?: string;
  status?: ClaimCard["status"];
};

export type ClaimFreeInput = {
  buyer: string;
  finalName: string;
  productName?: string;
  expansionName?: string;
  quantity?: number;
  priceChartingId?: string;
  canonicalUrl?: string;
  tags?: string;
  notes?: string;
};

export type PriceChartingCacheInput = {
  priceChartingId: string;
  canonicalUrl: string;
  sourceUrl: string;
  productName: string;
  normalizedName: string;
  expansionName: string;
  normalizedExpansion: string;
  cardNumber: string;
  loosePriceUsd: number | null;
  imageUrl: string;
  languageGroup?: LanguageGroup;
  searchKey: string;
};

export type PriceChartingCacheEntry = PriceChartingCacheInput & {
  cardType?: CardType;
  finish: string;
  tcgplayerPriceUsd: number | null;
  tcgplayerSubtype: string;
  imageFallbackUrl?: string;
  importedAt: string;
};

export type UnifiedCatalogEntry = {
  cardType?: CardType;
  catalogId: string;
  priceChartingId: string;
  tcgplayerProductId: string;
  canonicalUrl: string;
  sourceUrl: string;
  priceChartingUrl: string;
  tcgplayerUrl: string;
  productName: string;
  normalizedName: string;
  expansionName: string;
  normalizedExpansion: string;
  cardNumber: string;
  languageGroup: LanguageGroup;
  finish: string;
  loosePriceUsd: number | null;
  priceChartingPriceUsd: number | null;
  tcgplayerPriceUsd: number | null;
  tcgplayerSubtype: string;
  imageUrl: string;
  hasImage: boolean;
  hasPriceChartingPrice: boolean;
  hasTcgplayerPrice: boolean;
  searchKey: string;
  importedAt: string;
  updatedAt: string;
};

export type PriceChartingCacheStatus = {
  totalEntries: number;
  pricedEntries: number;
  lastRun: null | {
    id: string;
    category: string;
    status: "completed" | "failed";
    rowsReceived: number;
    rowsImported: number;
    rowsSkipped: number;
    errorMessage: string;
    startedAt: string;
    completedAt: string;
  };
};

export type TcgplayerPriceCacheInput = {
  tcgplayerProductId: string;
  subTypeName: string;
  lowPriceUsd: number | null;
  midPriceUsd: number | null;
  highPriceUsd: number | null;
  marketPriceUsd: number | null;
  directLowPriceUsd: number | null;
  sourceGroupId: string;
};

export type TcgplayerPriceCacheStatus = {
  totalEntries: number;
  pricedEntries: number;
  productEntries: number;
  linkedProductEntries: number;
  linkedCardIndexEntries: number;
  lastRun: null | {
    id: string;
    source: string;
    categoryId: string;
    sourceVersion: string;
    status: "completed" | "failed" | "skipped";
    groupsSeen: number;
    rowsReceived: number;
    rowsImported: number;
    rowsSkipped: number;
    errorMessage: string;
    startedAt: string;
    completedAt: string;
  };
};

export type CoolstuffPriceTarget = {
  priceChartingId: string;
  name: string;
  expansion: string;
  number: string;
  condition: string;
  finish: string;
  quantityOnHand: number;
  lastStatus: string;
  lastAttemptAt: string;
};

export type CoolstuffPriceObservation = {
  priceChartingId: string;
  condition: string;
  finish: string;
  status: "matched" | "not_found" | "ambiguous" | "failed";
  coolstuffUrl?: string;
  productName?: string;
  expansionName?: string;
  cardNumber?: string;
  sourceCondition?: string;
  priceUsd?: number | null;
  quantity?: number;
  confidence?: number;
  errorMessage?: string;
};

export type CoolstuffPriceStatus = {
  totalEntries: number;
  matchedEntries: number;
  notFoundEntries: number;
  ambiguousEntries: number;
  failedEntries: number;
  staleEntries: number;
  lastAttemptAt: string;
};

export type CoolstuffPriceQuote = {
  priceChartingId: string;
  status: "matched" | "not_found" | "ambiguous" | "failed" | "missing";
  priceUsd: number | null;
  url: string;
  searchUrl: string;
  confidence: number;
  sourceCondition: string;
  updatedAt: string;
};

export type PriceChartingImageCacheStatus = {
  totalEntries: number;
  pendingEntries: number;
  urlEntries: number;
  downloadedEntries: number;
  failedEntries: number;
  bytesStored: number;
  stockLinkedEntries: number;
};

export type ImageDatabaseQuality = {
  generatedAt: string;
  summary: {
    stockItems: number;
    stockItemsMissingImage: number;
    stockItemsMissingImageWithPriceCharting: number;
    productsUsingLocalImageUrls: number;
    openClaimCardsMissingImage: number;
    catalogEntries: number;
    catalogEntriesWithAnyImage: number;
    catalogEntriesDownloaded: number;
    imageCacheFailed: number;
    imageCachePending: number;
    imageCacheUrlFound: number;
  };
  priorities: Array<{
    key: string;
    label: string;
    count: number;
    severity: "ok" | "warn" | "danger";
    action: string;
  }>;
  stockMissingImage: Array<{
    inventoryItemId: string;
    sku: string;
    name: string;
    expansion: string;
    number: string;
    quantityOnHand: number;
    priceChartingId: string;
    cacheStatus: string;
    candidateImageUrl: string;
  }>;
  failedImages: Array<{
    priceChartingId: string;
    name: string;
    expansion: string;
    number: string;
    candidateImageUrl: string;
    attempts: number;
    errorMessage: string;
    canonicalUrl: string;
  }>;
  localImageRisks: Array<{
    productId: string;
    name: string;
    expansion: string;
    number: string;
    imageUrl: string;
    stockItems: number;
  }>;
};

export type CardIndexStatus = {
  totalEntries: number;
  priceChartingEntries: number;
  tcgplayerLinkedEntries: number;
  coolstuffLinkedEntries: number;
  imageLinkedEntries: number;
  matchedEntries: number;
  weakMatchEntries: number;
  conflictEntries: number;
  priceChartingOnlyEntries: number;
  lastRun: null | {
    source: string;
    status: "completed" | "failed";
    rowsSeen: number;
    rowsMatched: number;
    rowsWeak: number;
    rowsConflict: number;
    errorMessage: string;
    completedAt: string;
  };
};

export type CardIndexPriceChartingBatchResult = {
  processed: number;
  nextAfterId: string;
  complete: boolean;
  status: CardIndexStatus;
};

export type CardIndexEntry = {
  id: string;
  priceChartingId: string;
  canonicalName: string;
  canonicalExpansion: string;
  cardNumber: string;
  languageGroup: LanguageGroup;
  priceChartingUrl: string;
  tcgplayerProductId: string;
  tcgplayerUrl: string;
  tcgplayerImageUrl: string;
  coolstuffUrl: string;
  imageUrl: string;
  imageSource: string;
  matchConfidence: number;
  matchStatus: "pricecharting_only" | "matched" | "weak_match" | "conflict" | "manual";
  reviewStatus: "pending" | "approved" | "rejected" | "manual";
  reviewNote: string;
  evidence: Record<string, unknown>;
  updatedAt: string;
  reviewedAt?: string;
};

export type LanguageGroup = "english" | "chinese" | "japanese";

export type TcgCsvGroupInput = {
  groupId: number | string;
  name: string;
  abbreviation?: string;
};

export type TcgCsvProductInput = {
  productId: number | string;
  name: string;
  cleanName?: string;
  imageUrl?: string;
  url?: string;
  groupId: number | string;
  extendedData?: Array<{ name?: string; displayName?: string; value?: string }>;
};

export type CardIndexTcgCsvResult = {
  status: CardIndexStatus;
  rowsSeen: number;
  rowsMatched: number;
  rowsWeak: number;
  rowsConflict: number;
  rowsSkipped: number;
};

export type PriceChartingImageQueueEntry = {
  priceChartingId: string;
  productName: string;
  expansionName: string;
  cardNumber: string;
  canonicalUrl: string;
  sourceImageUrl: string;
  attempts: number;
  priority: number;
};

export type PriceChartingImageDownloadSuccess = {
  priceChartingId: string;
  sourceImageUrl: string;
  localPath: string;
  publicUrl: string;
  contentType: string;
  byteSize: number;
  contentHash: string;
};

export async function createOperationalDatabase(options: OperationalDatabaseOptions): Promise<PGlite> {
  const driver = options.driver || "pglite";
  let db: PGlite;
  if (driver === "postgres") {
    const databaseUrl = String(options.databaseUrl || "").trim();
    if (!databaseUrl) throw new Error("DATABASE_URL es obligatorio cuando ULTIMOTURNO_DB_DRIVER=postgres.");
    db = new PostgresOperationalDatabase({
      databaseUrl,
      ssl: options.ssl,
      poolMax: options.poolMax
    }) as unknown as PGlite;
  } else {
    const dataDir = options.dataDir || path.resolve(process.cwd(), ".data", "ultimoturno-pglite");
    await mkdir(dataDir, { recursive: true });
    const { PGlite } = await import("@electric-sql/pglite");
    db = markDatabaseDriver(new PGlite(dataDir), "pglite");
  }
  await runOperationalMigrations(db);
  await ensureOperationalBootstrap(db, options);
  return db;
}

const loginWindowMinutes = 15;
const maxFailuresPerEmail = 10;
const maxFailuresPerIp = 30;

export async function loginUser(db: PGlite, email: string, password: string, clientIp = ""): Promise<{ token: string; user: AuthenticatedUser }> {
  const failures = await db.query<{ by_email: string; by_ip: string }>(`
    select
      count(*) filter (where lower(email) = lower($1))::text as by_email,
      count(*) filter (where $2 <> '' and ip = $2)::text as by_ip
    from auth_login_failures
    where attempted_at > now() - ($3::text || ' minutes')::interval
  `, [email, clientIp, loginWindowMinutes]);
  if (Number(failures.rows[0]?.by_email || 0) >= maxFailuresPerEmail || Number(failures.rows[0]?.by_ip || 0) >= maxFailuresPerIp) {
    throw Object.assign(new Error(`Demasiados intentos fallidos. Espera ${loginWindowMinutes} minutos.`), { statusCode: 429 });
  }
  const result = await db.query<Record<string, unknown>>(`
    select id, business_id, display_name, email, password_hash
    from app_users
    where lower(email) = lower($1) and active = true
    limit 1
  `, [email]);
  const row = result.rows[0];
  if (!row || !verifyPassword(password, String(row.password_hash || ""))) {
    await db.query("insert into auth_login_failures (id, email, ip) values ($1, $2, $3)", [crypto.randomUUID(), email, clientIp]);
    throw Object.assign(new Error("Email o password incorrectos"), { statusCode: 401 });
  }
  await db.query("delete from auth_login_failures where lower(email) = lower($1) or attempted_at < now() - interval '1 day'", [email]);
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  await db.query("delete from app_sessions where expires_at < now()");
  await db.query(`
    insert into app_sessions (token_hash, business_id, user_id, expires_at)
    values ($1, $2, $3, now() + interval '14 days')
  `, [tokenHash, row.business_id, row.id]);
  await db.query("update app_users set last_login_at = now() where id = $1", [row.id]);
  return {
    token,
    user: {
      id: String(row.id),
      businessId: String(row.business_id),
      displayName: String(row.display_name),
      email: String(row.email || "")
    }
  };
}

export async function getUserByToken(db: PGlite, token: string): Promise<AuthenticatedUser | null> {
  if (!token) return null;
  const result = await db.query<Record<string, unknown>>(`
    select u.id, u.business_id, u.display_name, u.email
    from app_sessions s
    join app_users u on u.id = s.user_id
    where s.token_hash = $1 and s.expires_at > now() and u.active = true
    limit 1
  `, [hashToken(token)]);
  const row = result.rows[0];
  return row ? {
    id: String(row.id),
    businessId: String(row.business_id),
    displayName: String(row.display_name),
    email: String(row.email || "")
  } : null;
}

export async function logoutUser(db: PGlite, token: string): Promise<void> {
  await db.query("delete from app_sessions where token_hash = $1", [hashToken(token)]);
}

export async function getAuthenticatedUserContext(db: PGlite, token: string): Promise<AuthenticatedUserContext | null> {
  const user = await getUserByToken(db, token);
  if (!user) return null;
  const roles = await db.query<{ name: string }>(`
    select r.name
    from user_roles ur
    join roles r on r.id = ur.role_id
    where ur.user_id = $1 and r.business_id = $2
    order by r.name
  `, [user.id, user.businessId]);
  return { ...user, roles: roles.rows.map((row) => row.name) };
}

export async function listManagedUsers(db: PGlite, businessId: string): Promise<{ users: ManagedUser[] }> {
  const result = await db.query<Record<string, unknown>>(`
    select u.id, u.display_name, u.email, u.active, u.last_login_at, u.created_at,
      coalesce(json_agg(r.name order by r.name) filter (where r.name is not null), '[]'::json) as roles
    from app_users u
    left join user_roles ur on ur.user_id = u.id
    left join roles r on r.id = ur.role_id and r.business_id = u.business_id
    where u.business_id = $1 and u.display_name <> 'Sistema local'
    group by u.id
    order by u.active desc, u.display_name
  `, [businessId]);
  return { users: result.rows.map((row) => ({
    id: String(row.id),
    displayName: String(row.display_name),
    email: String(row.email || ""),
    active: Boolean(row.active),
    roles: Array.isArray(row.roles) ? row.roles.map(String) : [],
    lastLoginAt: row.last_login_at ? String(row.last_login_at) : undefined,
    createdAt: String(row.created_at)
  })) };
}

export async function createManagedUser(db: PGlite, input: {
  displayName: string;
  email: string;
  password: string;
  role: "admin" | "stock_owner";
}, actor: AuthenticatedUser): Promise<ManagedUser> {
  const displayName = input.displayName.trim();
  const email = input.email.trim().toLowerCase();
  if (!displayName) throw new Error("El nombre es obligatorio.");
  if (!email || !email.includes("@")) throw new Error("Ingresa un email valido.");
  if (input.password.length < 10) throw new Error("La password debe tener al menos 10 caracteres.");
  if (!(["admin", "stock_owner"] as const).includes(input.role)) throw new Error("Rol invalido.");
  const userId = crypto.randomUUID();
  await db.transaction(async (tx) => {
    const connection = tx as unknown as PGlite;
    const existing = await tx.query("select id from app_users where business_id = $1 and lower(email) = lower($2)", [actor.businessId, email]);
    if (existing.rows[0]) throw new Error("Ya existe un usuario con ese email.");
    const role = await tx.query<{ id: string }>("select id from roles where business_id = $1 and name = $2 limit 1", [actor.businessId, input.role]);
    if (!role.rows[0]) throw new Error("El rol solicitado no existe.");
    await tx.query(`
      insert into app_users (id, business_id, display_name, email, password_hash, active)
      values ($1, $2, $3, $4, $5, true)
    `, [userId, actor.businessId, displayName, email, hashPassword(input.password)]);
    await tx.query("insert into user_roles (user_id, role_id) values ($1, $2)", [userId, role.rows[0].id]);
    await writeAudit(connection, actor, "user.create", "app_user", userId, null, { displayName, email, role: input.role });
  });
  const created = (await listManagedUsers(db, actor.businessId)).users.find((user) => user.id === userId);
  if (!created) throw new Error("No se pudo leer el usuario creado.");
  return created;
}

export interface IsolatedStockUserInput {
  requestId: string;
  businessName: string;
  displayName: string;
  email: string;
  password: string;
}

export async function createIsolatedStockUser(db: PGlite, input: IsolatedStockUserInput, actor: AuthenticatedUser): Promise<{
  created: boolean;
  business: { id: string; name: string; slug: string };
  user: ManagedUser;
}> {
  if (!actor.roles?.includes("admin")) throw Object.assign(new Error("Se requiere rol administrador."), { statusCode: 403 });
  if (!input || typeof input !== "object" || [input.requestId, input.businessName, input.displayName, input.email, input.password].some(value => typeof value !== "string")) {
    throw Object.assign(new Error("Datos de alta incompletos."), { statusCode: 400 });
  }
  const requestId = input.requestId.toLowerCase();
  const businessName = input.businessName.trim();
  const displayName = input.displayName.trim();
  const email = input.email.trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(requestId) || requestId === actor.businessId
    || !businessName || businessName.length > 120 || !displayName || displayName.length > 120 || displayName.toLowerCase() === "sistema local"
    || !/^[^\s@]+@[^\s@]+$/.test(email) || email.length > 254 || input.password.length < 10 || input.password.length > 256) {
    throw Object.assign(new Error("Revisa el identificador, nombre, email y password del alta independiente."), { statusCode: 400 });
  }
  return inventoryTransaction(db, async connection => {
    // Only the main business can provision a tenant; lock it to serialize retries.
    const main = await connection.query("select id from businesses where id=$1 and slug=$2 for update", [actor.businessId, localBusinessSlug]);
    if (!main.rows[0]) throw Object.assign(new Error("El alta independiente requiere un administrador de UltimoTurno."), { statusCode: 403 });
    const slug = `stock-${requestId}`;
    const existing = await connection.query<{ id: string; name: string; slug: string }>("select id,name,slug from businesses where id=$1", [requestId]);
    if (existing.rows[0]) {
      const users = (await listManagedUsers(connection, requestId)).users;
      const user = users[0];
      if (existing.rows[0].slug !== slug || existing.rows[0].name !== businessName || users.length !== 1 || !user.active
        || user.email !== email || user.displayName !== displayName || user.roles.length !== 1 || user.roles[0] !== "stock_owner") {
        throw Object.assign(new Error("El identificador de alta ya fue utilizado con otros datos."), { statusCode: 409 });
      }
      return { created: false, business: existing.rows[0], user };
    }
    // Login uses email across businesses, so never reuse an existing identity.
    const duplicate = await connection.query("select id from app_users where lower(email)=lower($1) limit 1", [email]);
    if (duplicate.rows[0]) throw Object.assign(new Error("Ya existe un usuario con ese email."), { statusCode: 409 });
    const userId = crypto.randomUUID();
    const roleId = crypto.randomUUID();
    await connection.query("insert into businesses (id,name,slug) values ($1,$2,$3)", [requestId, businessName, slug]);
    await connection.query("insert into roles (id,business_id,name,description) values ($1,$2,'stock_owner','Usuario con inventario propio')", [roleId, requestId]);
    await connection.query("insert into app_users (id,business_id,display_name,email,password_hash,active) values ($1,$2,$3,$4,$5,true)", [userId, requestId, displayName, email, hashPassword(input.password)]);
    await connection.query("insert into user_roles (user_id,role_id) values ($1,$2)", [userId, roleId]);
    await writeAudit(connection, actor, "user.create-isolated-stock", "app_user", userId, null, { businessId: requestId, displayName, email, role: "stock_owner" });
    const user = (await listManagedUsers(connection, requestId)).users[0];
    return { created: true, business: { id: requestId, name: businessName, slug }, user };
  });
}

export async function createReseller(db: PGlite, input: {
  displayName: string;
  email: string;
  password: string;
  phone?: string;
  notes?: string;
  commissionPercent: number;
  creditLimitArs?: number | null;
}, actor: AuthenticatedUser): Promise<ResellerDashboard> {
  const displayName = input.displayName.trim();
  const email = input.email.trim().toLowerCase();
  const commissionPercent = Number(input.commissionPercent);
  const creditLimitArs = input.creditLimitArs == null ? null : Number(input.creditLimitArs);
  if (!displayName) throw new Error("El nombre del revendedor es obligatorio.");
  if (!email || !email.includes("@")) throw new Error("Ingresa un email valido.");
  if (input.password.length < 8) throw new Error("La password debe tener al menos 8 caracteres.");
  if (!Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 100) throw new Error("La comision debe estar entre 0 y 100.");
  if (creditLimitArs !== null && (!Number.isFinite(creditLimitArs) || creditLimitArs < 0)) throw new Error("El limite de mercaderia no es valido.");
  const userId = crypto.randomUUID();
  await inventoryTransaction(db, async (db) => {
    const existing = await db.query("select id from app_users where business_id = $1 and lower(email) = lower($2)", [actor.businessId, email]);
    if (existing.rows[0]) throw new Error("Ya existe un usuario con ese email.");
    await db.query(`
      insert into app_users (id, business_id, display_name, email, password_hash, active)
      values ($1, $2, $3, $4, $5, true)
    `, [userId, actor.businessId, displayName, email, hashPassword(input.password)]);
    const role = await db.query<{ id: string }>("select id from roles where business_id = $1 and name = 'reseller' limit 1", [actor.businessId]);
    if (!role.rows[0]) throw new Error("No existe el rol de revendedor.");
    await db.query("insert into user_roles (user_id, role_id) values ($1, $2)", [userId, role.rows[0].id]);
    await db.query(`
      insert into reseller_profiles (user_id, business_id, commission_percent, phone, notes, credit_limit_ars)
      values ($1, $2, $3, $4, $5, $6)
    `, [userId, actor.businessId, commissionPercent, input.phone?.trim() || "", input.notes?.trim() || "", creditLimitArs]);
    await writeAudit(db, actor, "reseller.create", "reseller", userId, null, { displayName, email, commissionPercent, creditLimitArs });
  });
  return getResellerDashboard(db, userId, actor.businessId);
}

export async function listResellers(db: PGlite, businessId: string): Promise<{ resellers: ResellerDashboard[] }> {
  const result = await db.query<{ user_id: string }>(`
    select rp.user_id
    from reseller_profiles rp
    where rp.business_id = $1
    order by rp.updated_at desc
  `, [businessId]);
  return { resellers: await Promise.all(result.rows.map((row) => getResellerDashboard(db, row.user_id, businessId, false))) };
}

export async function updateResellerCreditLimit(
  db: PGlite,
  resellerUserId: string,
  creditLimitArs: number | null,
  actor: AuthenticatedUser
): Promise<ResellerDashboard> {
  if (actor.roles && !actor.roles.includes("admin")) throw new Error("Se requiere rol administrador.");
  const normalized = creditLimitArs == null ? null : Number(creditLimitArs);
  if (normalized !== null && (!Number.isFinite(normalized) || normalized < 0)) throw new Error("El limite de mercaderia no es valido.");
  const before = await db.query<Record<string, unknown>>("select credit_limit_ars from reseller_profiles where user_id = $1 and business_id = $2", [resellerUserId, actor.businessId]);
  if (!before.rows[0]) throw new Error("Revendedor no encontrado.");
  await db.query("update reseller_profiles set credit_limit_ars = $1, updated_at = now() where user_id = $2 and business_id = $3", [normalized, resellerUserId, actor.businessId]);
  await writeAudit(db, actor, "reseller.credit_limit.update", "reseller", resellerUserId, before.rows[0], { creditLimitArs: normalized });
  return getResellerDashboard(db, resellerUserId, actor.businessId, false);
}

export async function getResellerDashboard(db: PGlite, resellerUserId: string, businessId: string, includeGlobalStock = true): Promise<ResellerDashboard> {
  const profileResult = await db.query<Record<string, unknown>>(`
    select u.id, u.display_name, u.email, u.active, rp.phone, rp.notes, rp.commission_percent, rp.credit_limit_ars
    from reseller_profiles rp
    join app_users u on u.id = rp.user_id
    where rp.user_id = $1 and rp.business_id = $2
    limit 1
  `, [resellerUserId, businessId]);
  const profile = profileResult.rows[0];
  if (!profile) throw new Error("Revendedor no encontrado.");
  const assignmentRows = await db.query<Record<string, unknown>>(`
    select rsa.inventory_item_id, rsa.quantity_assigned, rsa.quantity_sold, rsa.quantity_returned,
      ii.sku, ii.quantity_on_hand, ii.quantity_reserved, ii.active, ii.inventory_status, p.name, p.expansion, p.card_number, p.image_url,
      coalesce(cp.price_ars, 0) as price_ars
    from reseller_stock_assignments rsa
    join inventory_items ii on ii.id = rsa.inventory_item_id and ii.business_id = rsa.business_id
    join card_products p on p.id = ii.product_id
    left join current_prices cp on cp.inventory_item_id = ii.id
    where rsa.business_id = $1 and rsa.reseller_user_id = $2
    order by rsa.updated_at desc
  `, [businessId, resellerUserId]);
  const assignments: ResellerAssignment[] = assignmentRows.rows.map((row) => {
    const remaining = Math.max(0, Number(row.quantity_assigned) - Number(row.quantity_sold) - Number(row.quantity_returned));
    const stockAvailable = Math.max(0, Number(row.quantity_on_hand) - Number(row.quantity_reserved));
    return {
      inventoryItemId: String(row.inventory_item_id), sku: String(row.sku), name: String(row.name), expansion: String(row.expansion),
      number: String(row.card_number || ""), imageUrl: String(row.image_url || ""), assigned: Number(row.quantity_assigned),
      sold: Number(row.quantity_sold), returned: Number(row.quantity_returned), remaining, stockAvailable,
      sellable: row.active && row.inventory_status !== "not_for_sale" ? Math.min(remaining, stockAvailable) : 0, priceArs: Number(row.price_ars || 0)
    };
  });
  const globalStockRows = includeGlobalStock ? await db.query<Record<string, unknown>>(`
    select ii.id as inventory_item_id, ii.sku, greatest(0, ii.quantity_on_hand - ii.quantity_reserved) as available_quantity,
      p.name, p.expansion, p.card_number, p.image_url, v.language, v.condition, v.finish, ii.tags,
      coalesce(cp.price_ars, 0) as price_ars, cp.price_usd
    from inventory_items ii
    join card_products p on p.id = ii.product_id
    join card_variants v on v.id = ii.variant_id
    left join current_prices cp on cp.inventory_item_id = ii.id
    where ii.business_id = $1 and ii.active = true
      and ii.inventory_status <> 'not_for_sale'
      and ii.quantity_on_hand - ii.quantity_reserved > 0
    order by p.name, p.expansion, p.card_number, v.language, v.condition
  `, [businessId]) : { rows: [] };
  const globalStock: ResellerGlobalStockItem[] = globalStockRows.rows.map((row) => ({
    inventoryItemId: String(row.inventory_item_id), sku: String(row.sku), name: String(row.name), expansion: String(row.expansion),
    number: String(row.card_number || ""), imageUrl: String(row.image_url || ""), language: String(row.language || ""),
    condition: String(row.condition || ""), finish: String(row.finish || ""), tags: String(row.tags || ""), availableQuantity: Number(row.available_quantity || 0),
    priceArs: Number(row.price_ars || 0), priceUsd: row.price_usd == null ? null : Number(row.price_usd)
  }));
  await attachResellerInventoryMetadata(db, businessId, [...assignments, ...globalStock]);
  const requestRows = await db.query<Record<string, unknown>>(`
    select rsr.id, rsr.reseller_user_id, rsr.inventory_item_id, rsr.quantity_requested,
      rsr.price_ars_snapshot, rsr.created_at, ii.sku,
      case when ii.inventory_status = 'not_for_sale' then 0 else greatest(0, ii.quantity_on_hand - ii.quantity_reserved) end as available_quantity,
      p.name, p.expansion, p.card_number, p.image_url,
      v.language, v.condition, v.finish, coalesce(cp.price_ars, 0) as current_price_ars
    from reseller_stock_requests rsr
    join inventory_items ii on ii.id = rsr.inventory_item_id and ii.business_id = rsr.business_id
    join card_products p on p.id = ii.product_id
    join card_variants v on v.id = ii.variant_id
    left join current_prices cp on cp.inventory_item_id = ii.id
    where rsr.business_id = $1 and rsr.reseller_user_id = $2 and rsr.status = 'pending'
    order by rsr.created_at desc
  `, [businessId, resellerUserId]);
  const stockRequests: ResellerStockRequest[] = requestRows.rows.map((row) => ({
    id: String(row.id), resellerUserId: String(row.reseller_user_id), inventoryItemId: String(row.inventory_item_id),
    sku: String(row.sku), name: String(row.name), expansion: String(row.expansion), number: String(row.card_number || ""),
    imageUrl: String(row.image_url || ""), language: String(row.language || ""), condition: String(row.condition || ""),
    finish: String(row.finish || ""), quantityRequested: Number(row.quantity_requested),
    availableQuantity: Number(row.available_quantity || 0), priceArsSnapshot: Number(row.price_ars_snapshot || 0),
    currentPriceArs: Number(row.current_price_ars || 0), createdAt: String(row.created_at)
  }));
  const orders = await listResellerOrders(db, businessId, resellerUserId);
  const sales = await listResellerSales(db, businessId, resellerUserId);
  const settlementRows = await db.query<Record<string, unknown>>(`
    select id, amount_ars, note, settled_at from reseller_settlements
    where business_id = $1 and reseller_user_id = $2 order by settled_at desc
  `, [businessId, resellerUserId]);
  const settlements = settlementRows.rows.map((row) => ({ id: String(row.id), amountArs: Number(row.amount_ars), note: String(row.note || ""), settledAt: String(row.settled_at) }));
  const confirmed = sales.filter((sale) => sale.status === "confirmed");
  const grossSalesArs = confirmed.reduce((sum, sale) => sum + sale.grossTotalArs, 0);
  const commissionArs = confirmed.reduce((sum, sale) => sum + sale.commissionArs, 0);
  const netDueArs = confirmed.reduce((sum, sale) => sum + sale.netDueArs, 0);
  const settledArs = settlements.reduce((sum, settlement) => sum + settlement.amountArs, 0);
  const assignedValueArs = assignments.reduce((sum, item) => sum + item.remaining * item.priceArs, 0);
  const pendingRequestValueArs = stockRequests.reduce((sum, request) => sum + request.quantityRequested * request.currentPriceArs, 0);
  const creditLimitArs = profile.credit_limit_ars == null ? null : Number(profile.credit_limit_ars);
  return {
    reseller: { userId: String(profile.id), displayName: String(profile.display_name), email: String(profile.email || ""), phone: String(profile.phone || ""), notes: String(profile.notes || ""), active: Boolean(profile.active), commissionPercent: Number(profile.commission_percent), creditLimitArs },
    assignments, globalStock, stockRequests, orders, sales, settlements,
    summary: {
      assignedUnits: assignments.reduce((sum, item) => sum + item.assigned, 0),
      remainingUnits: assignments.reduce((sum, item) => sum + item.remaining, 0),
      sellableUnits: assignments.reduce((sum, item) => sum + item.sellable, 0),
      assignedValueArs, pendingRequestValueArs,
      availableCreditArs: creditLimitArs === null ? null : Math.max(0, creditLimitArs - assignedValueArs - pendingRequestValueArs),
      grossSalesArs, commissionArs, netDueArs, settledArs, outstandingArs: Math.max(0, netDueArs - settledArs)
    }
  };
}

async function attachResellerInventoryMetadata(db: PGlite, businessId: string, items: Array<ResellerAssignment | ResellerGlobalStockItem>) {
  if (!items.length) return;
  const result = await db.query<Record<string, unknown>>(`
    select ii.id, ii.card_type_override, ii.item_kind, ii.tags,
      p.name, p.expansion, p.card_number, v.language, v.condition, v.finish,
      pc.external_id as pricecharting_id, cie.tcgplayer_product_id,
      coalesce(nullif(pic.public_url, ''), nullif(cie.image_url, ''), nullif(pce.image_url, ''), '') as catalog_image
    from inventory_items ii
    join card_products p on p.id = ii.product_id
    join card_variants v on v.id = ii.variant_id
    left join lateral (
      select ei.external_id from external_identifiers ei
      join external_sources es on es.id = ei.source_id and es.name = 'pricecharting'
      where ei.business_id = ii.business_id and ei.product_id = ii.product_id
      order by ei.id limit 1
    ) pc on true
    left join pricecharting_cache_entries pce on pce.pricecharting_id = pc.external_id
    left join pricecharting_image_cache pic on pic.pricecharting_id = pc.external_id
    left join card_index_entries cie on cie.pricecharting_id = pc.external_id
    where ii.business_id = $1 and ii.id = any($2::uuid[])
  `, [businessId, [...new Set(items.map((item) => item.inventoryItemId))]]);
  const classifications = await classifyCatalogReferences(db, result.rows.map((row) => ({
    name: String(row.name), expansion: String(row.expansion), number: String(row.card_number || ''),
    languageGroup: inventoryCardLanguage(String(row.language)), priceChartingId: String(row.pricecharting_id || ''),
    tcgplayerProductId: String(row.tcgplayer_product_id || '')
  })));
  const metadata = new Map(result.rows.map((row, index) => [String(row.id), {
    itemKind: String(row.item_kind) as 'standard' | 'folder',
    cardType: row.item_kind === 'folder' ? undefined : isCardType(row.card_type_override) ? row.card_type_override : classifications[index].cardType,
    language: String(row.language), condition: String(row.condition), finish: String(row.finish), tags: String(row.tags || ''),
    imageFallbackUrl: String(row.catalog_image || '')
  }]));
  for (const item of items) {
    Object.assign(item, metadata.get(item.inventoryItemId));
    if (!item.imageUrl) item.imageUrl = item.imageFallbackUrl || '';
  }
}

export async function createResellerStockRequest(db: PGlite, input: { inventoryItemId: string; quantity: number }, actor: AuthenticatedUser): Promise<ResellerDashboard> {
  await applyResellerStockRequest(db, input, actor);
  return getResellerDashboard(db, actor.id, actor.businessId);
}

export async function applyResellerStockRequest(
  db: PGlite,
  input: { inventoryItemId: string; quantity: number },
  actor: AuthenticatedUser
): Promise<void> {
  const quantity = Number(input.quantity);
  if (!Number.isInteger(quantity) || quantity <= 0) throw new Error("La cantidad solicitada debe ser un entero positivo.");
  await inventoryTransaction(db, async (tx) => {
    const connection = tx as unknown as PGlite;
    const profile = await tx.query<Record<string, unknown>>("select credit_limit_ars from reseller_profiles where user_id = $1 and business_id = $2 for update", [actor.id, actor.businessId]);
    if (!profile.rows[0]) throw new Error("Revendedor no encontrado.");
    const item = await tx.query<Record<string, unknown>>(`
      select ii.quantity_on_hand, ii.quantity_reserved, ii.inventory_status, coalesce(cp.price_ars, 0) as price_ars
      from inventory_items ii
      left join current_prices cp on cp.inventory_item_id = ii.id
      where ii.id = $1 and ii.business_id = $2 and ii.active = true
      for update of ii
    `, [input.inventoryItemId, actor.businessId]);
    if (!item.rows[0]) throw new Error("La carta ya no existe.");
    if (item.rows[0].inventory_status === "not_for_sale") throw new Error("La carta esta marcada No venta.");
    const available = Number(item.rows[0].quantity_on_hand) - Number(item.rows[0].quantity_reserved);
    if (quantity > available) throw new Error(`Solo hay ${Math.max(0, available)} unidad(es) disponibles para solicitar.`);
    const creditLimitArs = profile.rows[0].credit_limit_ars == null ? null : Number(profile.rows[0].credit_limit_ars);
    if (creditLimitArs !== null) {
      const assignedValue = await tx.query<{ total: string }>(`
        select coalesce(sum(greatest(0, rsa.quantity_assigned - rsa.quantity_sold - rsa.quantity_returned) * coalesce(cp.price_ars, 0)), 0)::text as total
        from reseller_stock_assignments rsa
        left join current_prices cp on cp.inventory_item_id = rsa.inventory_item_id
        where rsa.business_id = $1 and rsa.reseller_user_id = $2
      `, [actor.businessId, actor.id]);
      const otherPendingValue = await tx.query<{ total: string }>(`
        select coalesce(sum(rsr.quantity_requested * coalesce(cp.price_ars, rsr.price_ars_snapshot)), 0)::text as total
        from reseller_stock_requests rsr
        left join current_prices cp on cp.inventory_item_id = rsr.inventory_item_id
        where rsr.business_id = $1 and rsr.reseller_user_id = $2 and rsr.status = 'pending' and rsr.inventory_item_id <> $3
      `, [actor.businessId, actor.id, input.inventoryItemId]);
      const projected = Number(assignedValue.rows[0]?.total || 0) + Number(otherPendingValue.rows[0]?.total || 0) + quantity * Number(item.rows[0].price_ars || 0);
      if (projected > creditLimitArs) {
        const availableCredit = Math.max(0, creditLimitArs - Number(assignedValue.rows[0]?.total || 0) - Number(otherPendingValue.rows[0]?.total || 0));
        throw new Error(`La solicitud supera tu limite de mercaderia. Cupo disponible: $ ${Math.round(availableCredit).toLocaleString("es-AR")}.`);
      }
    }
    await tx.query(`
      insert into reseller_stock_requests (
        id, business_id, reseller_user_id, inventory_item_id, quantity_requested, price_ars_snapshot
      ) values ($1, $2, $3, $4, $5, $6)
      on conflict (business_id, reseller_user_id, inventory_item_id) where status = 'pending'
      do update set quantity_requested = excluded.quantity_requested,
        price_ars_snapshot = excluded.price_ars_snapshot, updated_at = now()
    `, [crypto.randomUUID(), actor.businessId, actor.id, input.inventoryItemId, quantity, Number(item.rows[0].price_ars || 0)]);
    await writeAudit(connection, actor, "reseller.stock.request", "inventory_item", input.inventoryItemId, null, { quantity });
  });
}

export async function resolveResellerStockRequest(db: PGlite, requestId: string, input: { action: "approve" | "reject"; quantity?: number; priceArs?: number }, actor: AuthenticatedUser): Promise<ResellerDashboard> {
  const resellerUserId = await applyResellerStockResolution(db, requestId, input, actor);
  return getResellerDashboard(db, resellerUserId, actor.businessId);
}

export async function applyResellerStockResolution(
  db: PGlite,
  requestId: string,
  input: { action: "approve" | "reject"; quantity?: number; priceArs?: number },
  actor: AuthenticatedUser
): Promise<string> {
  if (actor.roles && !actor.roles.includes("admin")) throw new Error("Se requiere rol administrador.");
  let resellerUserId = "";
  await inventoryTransaction(db, async (tx) => {
    const connection = tx as unknown as PGlite;
    const target = await tx.query<{ reseller_user_id: string }>("select reseller_user_id from reseller_stock_requests where id = $1 and business_id = $2", [requestId, actor.businessId]);
    if (!target.rows[0]) throw new Error("La solicitud no existe.");
    await tx.query("select 1 from reseller_profiles where business_id = $1 and user_id = $2 for update", [actor.businessId, target.rows[0].reseller_user_id]);
    const request = await tx.query<Record<string, unknown>>(`
      select * from reseller_stock_requests
      where id = $1 and business_id = $2
      for update
    `, [requestId, actor.businessId]);
    const pending = request.rows[0];
    if (!pending) throw new Error("La solicitud no existe.");
    if (String(pending.status) !== "pending") throw new Error("La solicitud ya fue resuelta.");
    resellerUserId = String(pending.reseller_user_id);

    if (input.action === "reject") {
      await tx.query(`update reseller_stock_requests set status = 'rejected', reviewed_by = $1, reviewed_at = now(), updated_at = now() where id = $2`, [actor.id, requestId]);
      await writeAudit(connection, actor, "reseller.stock.request.reject", "reseller_stock_request", requestId, pending, { status: "rejected" });
      return;
    }
    if (input.action !== "approve") throw new Error("Accion de solicitud invalida.");

    const quantity = Number(input.quantity ?? pending.quantity_requested);
    const priceArs = Number(input.priceArs ?? pending.price_ars_snapshot);
    if (!Number.isInteger(quantity) || quantity <= 0) throw new Error("La cantidad aprobada debe ser un entero positivo.");
    if (!Number.isFinite(priceArs) || priceArs < 0) throw new Error("El precio aprobado no es valido.");
    const item = await tx.query<Record<string, unknown>>(`
      select ii.quantity_on_hand, ii.quantity_reserved, ii.inventory_status, coalesce(cp.price_ars, 0) as current_price_ars
      from inventory_items ii
      left join current_prices cp on cp.inventory_item_id = ii.id
      where ii.id = $1 and ii.business_id = $2 and ii.active = true
      for update of ii
    `, [pending.inventory_item_id, actor.businessId]);
    if (!item.rows[0]) throw new Error("La carta ya no existe.");
    if (item.rows[0].inventory_status === "not_for_sale") throw new Error("La carta esta marcada No venta.");
    const assigned = await tx.query<{ total: string }>(`
      select coalesce(sum(quantity_assigned - quantity_sold - quantity_returned), 0)::text as total
      from reseller_stock_assignments where business_id = $1 and inventory_item_id = $2
    `, [actor.businessId, pending.inventory_item_id]);
    const assignableQuantity = Math.max(0, Number(item.rows[0].quantity_on_hand) - Number(item.rows[0].quantity_reserved));
    if (Number(assigned.rows[0]?.total || 0) + quantity > assignableQuantity) {
      throw new Error("No hay suficientes unidades libres para aprobar esta asignacion. Las unidades reservadas no se pueden consignar manualmente.");
    }
    const profile = await tx.query<Record<string, unknown>>("select credit_limit_ars from reseller_profiles where user_id = $1 and business_id = $2 for update", [resellerUserId, actor.businessId]);
    const creditLimitArs = profile.rows[0]?.credit_limit_ars == null ? null : Number(profile.rows[0].credit_limit_ars);
    if (creditLimitArs !== null) {
      const assignedValue = await tx.query<{ total: string }>(`
        select coalesce(sum(greatest(0, rsa.quantity_assigned - rsa.quantity_sold - rsa.quantity_returned) * coalesce(cp.price_ars, 0)), 0)::text as total
        from reseller_stock_assignments rsa
        left join current_prices cp on cp.inventory_item_id = rsa.inventory_item_id
        where rsa.business_id = $1 and rsa.reseller_user_id = $2
      `, [actor.businessId, resellerUserId]);
      const existingTarget = await tx.query<{ remaining: string }>(`
        select coalesce(quantity_assigned - quantity_sold - quantity_returned, 0)::text as remaining
        from reseller_stock_assignments
        where business_id = $1 and reseller_user_id = $2 and inventory_item_id = $3
      `, [actor.businessId, resellerUserId, pending.inventory_item_id]);
      const otherPendingValue = await tx.query<{ total: string }>(`
        select coalesce(sum(rsr.quantity_requested * coalesce(cp.price_ars, rsr.price_ars_snapshot)), 0)::text as total
        from reseller_stock_requests rsr
        left join current_prices cp on cp.inventory_item_id = rsr.inventory_item_id
        where rsr.business_id = $1 and rsr.reseller_user_id = $2 and rsr.status = 'pending' and rsr.id <> $3
      `, [actor.businessId, resellerUserId, requestId]);
      const currentTargetValue = Number(existingTarget.rows[0]?.remaining || 0) * Number(item.rows[0].current_price_ars || 0);
      const approvedTargetValue = (Number(existingTarget.rows[0]?.remaining || 0) + quantity) * priceArs;
      const projected = Number(assignedValue.rows[0]?.total || 0) - currentTargetValue + approvedTargetValue + Number(otherPendingValue.rows[0]?.total || 0);
      if (projected > creditLimitArs) throw new Error("La aprobacion supera el limite de mercaderia del revendedor.");
    }
    await tx.query(`
      insert into current_prices (inventory_item_id, business_id, price_ars, price_usd, manual_override)
      values ($1, $2, $3, null, true)
      on conflict (inventory_item_id) do update set price_ars = excluded.price_ars, manual_override = true, updated_at = now()
    `, [pending.inventory_item_id, actor.businessId, priceArs]);
    await tx.query(`
      insert into reseller_stock_assignments (id, business_id, reseller_user_id, inventory_item_id, quantity_assigned)
      values ($1, $2, $3, $4, $5)
      on conflict (business_id, reseller_user_id, inventory_item_id)
      do update set quantity_assigned = reseller_stock_assignments.quantity_assigned + excluded.quantity_assigned, updated_at = now()
    `, [crypto.randomUUID(), actor.businessId, resellerUserId, pending.inventory_item_id, quantity]);
    await tx.query(`insert into reseller_stock_events (id, business_id, reseller_user_id, inventory_item_id, event_type, quantity, created_by) values ($1, $2, $3, $4, 'assign', $5, $6)`, [crypto.randomUUID(), actor.businessId, resellerUserId, pending.inventory_item_id, quantity, actor.id]);
    await tx.query(`
      update reseller_stock_requests set status = 'approved', resolved_quantity = $1, resolved_price_ars = $2,
        reviewed_by = $3, reviewed_at = now(), updated_at = now() where id = $4
    `, [quantity, priceArs, actor.id, requestId]);
    await writeAudit(connection, actor, "reseller.stock.request.approve", "reseller_stock_request", requestId, pending, { status: "approved", quantity, priceArs });
  });
  return resellerUserId;
}

async function listResellerOrders(db: PGlite, businessId: string, resellerUserId: string): Promise<ResellerOrder[]> {
  const result = await db.query<Record<string, unknown>>(`
    select ro.id, ro.reseller_user_id, ro.customer_name, ro.status, ro.fulfillment_status, ro.payment_status,
      ro.total_ars, ro.notes, ro.converted_sale_id, ro.packed_at, ro.delivered_at, ro.paid_at, ro.created_at,
      roi.inventory_item_id, roi.quantity, roi.unit_price_ars,
      roi.line_total_ars, ii.sku, p.name
    from reseller_orders ro
    left join reseller_order_items roi on roi.order_id = ro.id
    left join inventory_items ii on ii.id = roi.inventory_item_id
    left join card_products p on p.id = ii.product_id
    where ro.business_id = $1 and ro.reseller_user_id = $2
    order by ro.created_at desc, roi.id
  `, [businessId, resellerUserId]);
  const records = new Map<string, ResellerOrder>();
  for (const row of result.rows) {
    const id = String(row.id);
    const order = records.get(id) || {
      id, resellerUserId: String(row.reseller_user_id), customerName: String(row.customer_name || ""),
      status: String(row.status) as ResellerOrder["status"], totalArs: Number(row.total_ars || 0), notes: String(row.notes || ""),
      fulfillmentStatus: String(row.fulfillment_status || "to_pack") as ResellerOrder["fulfillmentStatus"],
      paymentStatus: String(row.payment_status || "pending") as ResellerOrder["paymentStatus"],
      convertedSaleId: String(row.converted_sale_id || ""), packedAt: row.packed_at ? String(row.packed_at) : undefined,
      deliveredAt: row.delivered_at ? String(row.delivered_at) : undefined, paidAt: row.paid_at ? String(row.paid_at) : undefined,
      createdAt: String(row.created_at), lines: []
    };
    if (row.inventory_item_id) order.lines.push({ inventoryItemId: String(row.inventory_item_id), sku: String(row.sku || ""), name: String(row.name || ""), quantity: Number(row.quantity), unitPriceArs: Number(row.unit_price_ars), lineTotalArs: Number(row.line_total_ars) });
    records.set(id, order);
  }
  return [...records.values()];
}

async function listResellerSales(db: PGlite, businessId: string, resellerUserId: string): Promise<ResellerSale[]> {
  const result = await db.query<Record<string, unknown>>(`
    select rs.id, rs.reseller_user_id, u.display_name as reseller_name, rs.customer_name, rs.status,
      rs.gross_total_ars, rs.commission_percent, rs.commission_ars, rs.net_due_ars, rs.notes, rs.sold_at,
      rsi.inventory_item_id, rsi.quantity, rsi.unit_price_ars, rsi.line_total_ars, ii.sku, p.name
    from reseller_sales rs
    join app_users u on u.id = rs.reseller_user_id
    left join reseller_sale_items rsi on rsi.sale_id = rs.id
    left join inventory_items ii on ii.id = rsi.inventory_item_id
    left join card_products p on p.id = ii.product_id
    where rs.business_id = $1 and rs.reseller_user_id = $2
    order by rs.sold_at desc, rsi.id
  `, [businessId, resellerUserId]);
  const records = new Map<string, ResellerSale>();
  for (const row of result.rows) {
    const id = String(row.id);
    const sale = records.get(id) || {
      id, resellerUserId: String(row.reseller_user_id), resellerName: String(row.reseller_name), customerName: String(row.customer_name || ""),
      status: String(row.status) as ResellerSale["status"], grossTotalArs: Number(row.gross_total_ars), commissionPercent: Number(row.commission_percent),
      commissionArs: Number(row.commission_ars), netDueArs: Number(row.net_due_ars), notes: String(row.notes || ""), soldAt: String(row.sold_at), lines: []
    };
    if (row.inventory_item_id) sale.lines.push({ inventoryItemId: String(row.inventory_item_id), sku: String(row.sku), name: String(row.name), quantity: Number(row.quantity), unitPriceArs: Number(row.unit_price_ars), lineTotalArs: Number(row.line_total_ars) });
    records.set(id, sale);
  }
  return [...records.values()];
}

export async function assignResellerStock(db: PGlite, resellerUserId: string, inventoryItemId: string, quantity: number, actor: AuthenticatedUser): Promise<ResellerDashboard> {
  await applyResellerStockAssignment(db, resellerUserId, inventoryItemId, quantity, actor);
  return getResellerDashboard(db, resellerUserId, actor.businessId);
}

export async function applyResellerStockAssignment(db: PGlite, resellerUserId: string, inventoryItemId: string, quantity: number, actor: AuthenticatedUser): Promise<void> {
  if (!Number.isInteger(quantity) || quantity <= 0) throw new Error("La cantidad a asignar debe ser un entero positivo.");
  await inventoryTransaction(db, async (db) => {
    const reseller = await db.query<Record<string, unknown>>("select credit_limit_ars from reseller_profiles where user_id = $1 and business_id = $2 for update", [resellerUserId, actor.businessId]);
    if (!reseller.rows[0]) throw new Error("Revendedor no encontrado.");
    const item = await db.query<Record<string, unknown>>(`
      select ii.quantity_on_hand, ii.quantity_reserved, ii.owner_user_id, ii.inventory_status, coalesce(cp.price_ars, 0) as price_ars
      from inventory_items ii left join current_prices cp on cp.inventory_item_id = ii.id
      where ii.id = $1 and ii.business_id = $2 and ii.active = true for update of ii
    `, [inventoryItemId, actor.businessId]);
    if (!item.rows[0]) throw new Error("La carta ya no existe.");
    if (item.rows[0].inventory_status === "not_for_sale") throw new Error("La carta esta marcada No venta.");
    const ownerRestricted = actor.roles?.includes("stock_owner") && !actor.roles.includes("admin");
    if (ownerRestricted && String(item.rows[0].owner_user_id || "") !== actor.id) {
      throw new Error("No podes asignar stock de otro propietario.");
    }
    const assigned = await db.query<{ total: string }>(`
      select coalesce(sum(quantity_assigned - quantity_sold - quantity_returned), 0)::text as total
      from reseller_stock_assignments where business_id = $1 and inventory_item_id = $2
    `, [actor.businessId, inventoryItemId]);
    const assignableQuantity = Math.max(0, Number(item.rows[0].quantity_on_hand) - Number(item.rows[0].quantity_reserved));
    if (Number(assigned.rows[0]?.total || 0) + quantity > assignableQuantity) throw new Error("No hay suficientes unidades libres para asignar. Las unidades reservadas por ordenes no se pueden consignar manualmente.");
    const creditLimitArs = reseller.rows[0].credit_limit_ars == null ? null : Number(reseller.rows[0].credit_limit_ars);
    if (creditLimitArs !== null) {
      const assignedValue = await db.query<{ total: string }>(`
        select coalesce(sum(greatest(0, rsa.quantity_assigned - rsa.quantity_sold - rsa.quantity_returned) * coalesce(cp.price_ars, 0)), 0)::text as total
        from reseller_stock_assignments rsa left join current_prices cp on cp.inventory_item_id = rsa.inventory_item_id
        where rsa.business_id = $1 and rsa.reseller_user_id = $2
      `, [actor.businessId, resellerUserId]);
      const pendingValue = await db.query<{ total: string }>(`
        select coalesce(sum(rsr.quantity_requested * coalesce(cp.price_ars, rsr.price_ars_snapshot)), 0)::text as total
        from reseller_stock_requests rsr left join current_prices cp on cp.inventory_item_id = rsr.inventory_item_id
        where rsr.business_id = $1 and rsr.reseller_user_id = $2 and rsr.status = 'pending'
      `, [actor.businessId, resellerUserId]);
      const projected = Number(assignedValue.rows[0]?.total || 0) + Number(pendingValue.rows[0]?.total || 0) + quantity * Number(item.rows[0].price_ars || 0);
      if (projected > creditLimitArs) throw new Error("La asignacion supera el limite de mercaderia del revendedor.");
    }
    await db.query(`
      insert into reseller_stock_assignments (id, business_id, reseller_user_id, inventory_item_id, quantity_assigned)
      values ($1, $2, $3, $4, $5)
      on conflict (business_id, reseller_user_id, inventory_item_id)
      do update set quantity_assigned = reseller_stock_assignments.quantity_assigned + excluded.quantity_assigned, updated_at = now()
    `, [crypto.randomUUID(), actor.businessId, resellerUserId, inventoryItemId, quantity]);
    await db.query(`insert into reseller_stock_events (id, business_id, reseller_user_id, inventory_item_id, event_type, quantity, created_by) values ($1, $2, $3, $4, 'assign', $5, $6)`, [crypto.randomUUID(), actor.businessId, resellerUserId, inventoryItemId, quantity, actor.id]);
    await writeAudit(db, actor, "reseller.stock.assign", "reseller", resellerUserId, null, { inventoryItemId, quantity });
  });
}

export async function updateResellerAssignmentPrice(
  db: PGlite,
  resellerUserId: string,
  inventoryItemId: string,
  priceArs: number,
  actor: AuthenticatedUser
): Promise<ResellerDashboard> {
  if (actor.roles && !actor.roles.includes("admin")) throw new Error("Se requiere rol administrador.");
  const normalizedPrice = Number(priceArs);
  if (!Number.isFinite(normalizedPrice) || normalizedPrice < 0) throw new Error("El precio de venta no es valido.");
  const assignment = await db.query(`
    select 1 from reseller_stock_assignments
    where business_id = $1 and reseller_user_id = $2 and inventory_item_id = $3
  `, [actor.businessId, resellerUserId, inventoryItemId]);
  if (!assignment.rows[0]) throw new Error("La carta no esta asignada a este revendedor.");
  const before = await db.query<Record<string, unknown>>("select price_ars, price_usd from current_prices where inventory_item_id = $1 and business_id = $2", [inventoryItemId, actor.businessId]);
  await db.query(`
    insert into current_prices (inventory_item_id, business_id, price_ars, price_usd, manual_override)
    values ($1, $2, $3, null, true)
    on conflict (inventory_item_id) do update set price_ars = excluded.price_ars, manual_override = true, updated_at = now()
  `, [inventoryItemId, actor.businessId, normalizedPrice]);
  await writeAudit(db, actor, "reseller.assignment.price.update", "inventory_item", inventoryItemId, before.rows[0] || null, { resellerUserId, priceArs: normalizedPrice });
  return getResellerDashboard(db, resellerUserId, actor.businessId, false);
}

export async function returnResellerStock(db: PGlite, resellerUserId: string, inventoryItemId: string, quantity: number, actor: AuthenticatedUser): Promise<ResellerDashboard> {
  if (!Number.isInteger(quantity) || quantity <= 0) throw new Error("La cantidad devuelta debe ser un entero positivo.");
  await inventoryTransaction(db, async (db) => {
    const assignment = await db.query<Record<string, unknown>>("select * from reseller_stock_assignments where business_id = $1 and reseller_user_id = $2 and inventory_item_id = $3 for update", [actor.businessId, resellerUserId, inventoryItemId]);
    const row = assignment.rows[0];
    if (!row || quantity > Number(row.quantity_assigned) - Number(row.quantity_sold) - Number(row.quantity_returned)) throw new Error("La devolucion supera las unidades pendientes del revendedor.");
    await db.query("update reseller_stock_assignments set quantity_returned = quantity_returned + $1, updated_at = now() where id = $2", [quantity, row.id]);
    await db.query(`insert into reseller_stock_events (id, business_id, reseller_user_id, inventory_item_id, event_type, quantity, created_by) values ($1, $2, $3, $4, 'return', $5, $6)`, [crypto.randomUUID(), actor.businessId, resellerUserId, inventoryItemId, quantity, actor.id]);
    await writeAudit(db, actor, "reseller.stock.return", "reseller", resellerUserId, null, { inventoryItemId, quantity });
  });
  return getResellerDashboard(db, resellerUserId, actor.businessId);
}

export async function createResellerOrder(db: PGlite, input: { customerName?: string; notes?: string; lines: CommerceLineInput[] }, actor: AuthenticatedUser): Promise<ResellerDashboard> {
  if (!input.lines?.length) throw new Error("Agrega al menos una carta al pedido.");
  const quantities = new Map<string, { quantity: number; unitPriceArs: number }>();
  for (const line of input.lines) {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0 || !Number.isFinite(line.unitPriceArs) || line.unitPriceArs < 0) throw new Error("Revisa cantidades y precios del pedido.");
    const current = quantities.get(line.inventoryItemId);
    if (current && current.unitPriceArs !== line.unitPriceArs) throw new Error("Una misma carta no puede tener dos precios en el pedido.");
    quantities.set(line.inventoryItemId, { quantity: (current?.quantity || 0) + line.quantity, unitPriceArs: line.unitPriceArs });
  }
  const orderId = crypto.randomUUID();
  const totalArs = [...quantities.values()].reduce((sum, line) => sum + line.quantity * line.unitPriceArs, 0);
  await inventoryTransaction(db, async (db) => {
    const profile = await db.query("select 1 from reseller_profiles where user_id = $1 and business_id = $2", [actor.id, actor.businessId]);
    if (!profile.rows[0]) throw new Error("El usuario no es un revendedor activo.");
    for (const [inventoryItemId, line] of quantities) {
      const result = await db.query<Record<string, unknown>>(`
        select rsa.quantity_assigned, rsa.quantity_sold, rsa.quantity_returned, ii.quantity_on_hand, ii.quantity_reserved
        from reseller_stock_assignments rsa
        join inventory_items ii on ii.id = rsa.inventory_item_id and ii.business_id = rsa.business_id
        where rsa.business_id = $1 and rsa.reseller_user_id = $2 and rsa.inventory_item_id = $3
      `, [actor.businessId, actor.id, inventoryItemId]);
      const row = result.rows[0];
      const assignedRemaining = row ? Number(row.quantity_assigned) - Number(row.quantity_sold) - Number(row.quantity_returned) : 0;
      const stockAvailable = row ? Number(row.quantity_on_hand) - Number(row.quantity_reserved) : 0;
      if (!row || line.quantity > Math.min(assignedRemaining, stockAvailable)) throw new Error("El pedido supera las unidades disponibles para vender.");
    }
    await db.query(`insert into reseller_orders (id,business_id,reseller_user_id,customer_name,total_ars,notes) values ($1,$2,$3,$4,$5,$6)`, [orderId, actor.businessId, actor.id, input.customerName?.trim() || "Pedido sin nombre", totalArs, input.notes?.trim() || ""]);
    for (const [inventoryItemId, line] of quantities) {
      await db.query(`insert into reseller_order_items (id,business_id,order_id,inventory_item_id,quantity,unit_price_ars,line_total_ars) values ($1,$2,$3,$4,$5,$6,$7)`, [crypto.randomUUID(), actor.businessId, orderId, inventoryItemId, line.quantity, line.unitPriceArs, line.quantity * line.unitPriceArs]);
    }
    await writeAudit(db, actor, "reseller.order.create", "reseller_order", orderId, null, { totalArs, customerName: input.customerName || "" });
  });
  return getResellerDashboard(db, actor.id, actor.businessId);
}

export async function cancelOwnResellerOrder(db: PGlite, orderId: string, actor: AuthenticatedUser): Promise<ResellerDashboard> {
  const result = await db.query<Record<string, unknown>>(`
    update reseller_orders set status = 'cancelled', cancelled_at = now(), updated_at = now()
    where id = $1 and business_id = $2 and reseller_user_id = $3 and status = 'pending'
    returning *
  `, [orderId, actor.businessId, actor.id]);
  if (!result.rows[0]) throw new Error("El pedido no existe o ya no esta pendiente.");
  await writeAudit(db, actor, "reseller.order.cancel", "reseller_order", orderId, result.rows[0], { status: "cancelled" });
  return getResellerDashboard(db, actor.id, actor.businessId);
}

export async function updateOwnResellerOrderWorkflow(
  db: PGlite,
  orderId: string,
  input: { fulfillmentStatus?: ResellerOrder["fulfillmentStatus"]; paymentStatus?: ResellerOrder["paymentStatus"] },
  actor: AuthenticatedUser
): Promise<ResellerDashboard> {
  const fulfillmentStatuses: ResellerOrder["fulfillmentStatus"][] = ["to_pack", "to_deliver", "delivered"];
  const paymentStatuses: ResellerOrder["paymentStatus"][] = ["pending", "paid"];
  if (input.fulfillmentStatus && !fulfillmentStatuses.includes(input.fulfillmentStatus)) throw new Error("Estado de preparacion invalido.");
  if (input.paymentStatus && !paymentStatuses.includes(input.paymentStatus)) throw new Error("Estado de pago invalido.");
  if (!input.fulfillmentStatus && !input.paymentStatus) throw new Error("No se envio ningun estado para actualizar.");

  const current = await db.query<Record<string, unknown>>(`
    select * from reseller_orders
    where id = $1 and business_id = $2 and reseller_user_id = $3
  `, [orderId, actor.businessId, actor.id]);
  const previous = current.rows[0];
  if (!previous || previous.status !== "converted") throw new Error("Primero confirma la venta para gestionar la entrega y el pago.");
  const fulfillmentStatus = input.fulfillmentStatus || String(previous.fulfillment_status) as ResellerOrder["fulfillmentStatus"];
  const paymentStatus = input.paymentStatus || String(previous.payment_status) as ResellerOrder["paymentStatus"];
  const result = await db.query<Record<string, unknown>>(`
    update reseller_orders set
      fulfillment_status = $4,
      payment_status = $5,
      packed_at = case when $4 in ('to_deliver', 'delivered') then coalesce(packed_at, now()) else null end,
      delivered_at = case when $4 = 'delivered' then coalesce(delivered_at, now()) else null end,
      paid_at = case when $5 = 'paid' then coalesce(paid_at, now()) else null end,
      updated_at = now()
    where id = $1 and business_id = $2 and reseller_user_id = $3 and status = 'converted'
    returning *
  `, [orderId, actor.businessId, actor.id, fulfillmentStatus, paymentStatus]);
  if (!result.rows[0]) throw new Error("No se pudo actualizar el pedido.");
  await writeAudit(db, actor, "reseller.order.workflow", "reseller_order", orderId, previous, result.rows[0]);
  return getResellerDashboard(db, actor.id, actor.businessId);
}

export async function confirmOwnResellerOrder(db: PGlite, orderId: string, actor: AuthenticatedUser): Promise<ResellerDashboard> {
  const result = await db.query<Record<string, unknown>>(`
    select ro.customer_name, ro.notes, ro.status, roi.inventory_item_id, roi.quantity, roi.unit_price_ars
    from reseller_orders ro
    join reseller_order_items roi on roi.order_id = ro.id
    where ro.id = $1 and ro.business_id = $2 and ro.reseller_user_id = $3
    order by roi.id
  `, [orderId, actor.businessId, actor.id]);
  if (!result.rows[0] || result.rows[0].status !== "pending") throw new Error("El pedido no existe o ya no esta pendiente.");
  await createResellerSale(db, {
    customerName: String(result.rows[0].customer_name || ""),
    notes: String(result.rows[0].notes || ""),
    resellerOrderId: orderId,
    lines: result.rows.map((row) => ({ inventoryItemId: String(row.inventory_item_id), quantity: Number(row.quantity), unitPriceArs: Number(row.unit_price_ars) }))
  }, actor);
  return getResellerDashboard(db, actor.id, actor.businessId);
}

export async function createResellerSale(db: PGlite, input: { customerName?: string; notes?: string; resellerOrderId?: string; lines: CommerceLineInput[] }, actor: AuthenticatedUser): Promise<ResellerSale> {
  if (!input.lines?.length) throw new Error("Agrega al menos una carta a la venta.");
  const quantities = new Map<string, { quantity: number; unitPriceArs: number }>();
  for (const line of input.lines) {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0 || !Number.isFinite(line.unitPriceArs) || line.unitPriceArs < 0) throw new Error("Revisa cantidades y precios de la venta.");
    const current = quantities.get(line.inventoryItemId);
    if (current && current.unitPriceArs !== line.unitPriceArs) throw new Error("Una misma carta no puede tener dos precios en la venta.");
    quantities.set(line.inventoryItemId, { quantity: (current?.quantity || 0) + line.quantity, unitPriceArs: line.unitPriceArs });
  }
  const profile = await db.query<{ commission_percent: string }>("select commission_percent from reseller_profiles where user_id = $1 and business_id = $2", [actor.id, actor.businessId]);
  if (!profile.rows[0]) throw new Error("El usuario no es un revendedor activo.");
  const commissionPercent = Number(profile.rows[0].commission_percent);
  const saleId = crypto.randomUUID();
  const grossTotalArs = [...quantities.values()].reduce((sum, line) => sum + line.quantity * line.unitPriceArs, 0);
  const commissionArs = Math.round(grossTotalArs * commissionPercent) / 100;
  const netDueArs = grossTotalArs - commissionArs;
  await inventoryTransaction(db, async (db) => {
    if (input.resellerOrderId) {
      const order = await db.query<Record<string, unknown>>("select status from reseller_orders where id = $1 and business_id = $2 and reseller_user_id = $3 for update", [input.resellerOrderId, actor.businessId, actor.id]);
      if (!order.rows[0] || order.rows[0].status !== "pending") throw new Error("El pedido ya no esta pendiente.");
    }
    await db.query(`insert into reseller_sales (id, business_id, reseller_user_id, customer_name, gross_total_ars, commission_percent, commission_ars, net_due_ars, notes, reseller_order_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [saleId, actor.businessId, actor.id, input.customerName?.trim() || "Venta sin nombre", grossTotalArs, commissionPercent, commissionArs, netDueArs, input.notes?.trim() || "", input.resellerOrderId || null]);
    for (const [inventoryItemId, line] of quantities) {
      const assignment = await db.query<Record<string, unknown>>("select * from reseller_stock_assignments where business_id = $1 and reseller_user_id = $2 and inventory_item_id = $3 for update", [actor.businessId, actor.id, inventoryItemId]);
      const assigned = assignment.rows[0];
      if (!assigned || line.quantity > Number(assigned.quantity_assigned) - Number(assigned.quantity_sold) - Number(assigned.quantity_returned)) throw new Error("La venta supera las unidades asignadas.");
      const inventory = await db.query<Record<string, unknown>>("select quantity_on_hand, quantity_reserved, inventory_status from inventory_items where id = $1 and business_id = $2 and active = true for update", [inventoryItemId, actor.businessId]);
      const stock = inventory.rows[0];
      if (stock?.inventory_status === "not_for_sale") throw new Error("La carta esta marcada No venta.");
      if (!stock || line.quantity > Number(stock.quantity_on_hand) - Number(stock.quantity_reserved)) throw new Error("UltimoTurno vendio parte de este stock. Actualiza el portal antes de confirmar.");
      await db.query("update inventory_items set quantity_on_hand = quantity_on_hand - $1, updated_at = now() where id = $2 and business_id = $3", [line.quantity, inventoryItemId, actor.businessId]);
      await db.query("update reseller_stock_assignments set quantity_sold = quantity_sold + $1, updated_at = now() where id = $2", [line.quantity, assigned.id]);
      await db.query(`insert into reseller_sale_items (id, business_id, sale_id, inventory_item_id, quantity, unit_price_ars, line_total_ars) values ($1,$2,$3,$4,$5,$6,$7)`, [crypto.randomUUID(), actor.businessId, saleId, inventoryItemId, line.quantity, line.unitPriceArs, line.quantity * line.unitPriceArs]);
      await db.query(`insert into inventory_movements (id,business_id,inventory_item_id,movement_type,quantity_delta,reference_type,reference_id,idempotency_key,note,created_by) values ($1,$2,$3,'reseller_sale',$4,'reseller_sale',$5,$6,$7,$8)`, [crypto.randomUUID(), actor.businessId, inventoryItemId, -line.quantity, saleId, `reseller-sale-${saleId}-${inventoryItemId}`, `Venta por ${actor.displayName}`, actor.id]);
      await db.query(`insert into reseller_stock_events (id,business_id,reseller_user_id,inventory_item_id,event_type,quantity,reference_type,reference_id,created_by) values ($1,$2,$3,$4,'sale',$5,'reseller_sale',$6,$7)`, [crypto.randomUUID(), actor.businessId, actor.id, inventoryItemId, line.quantity, saleId, actor.id]);
    }
    if (input.resellerOrderId) await db.query("update reseller_orders set status = 'converted', converted_sale_id = $1, updated_at = now() where id = $2", [saleId, input.resellerOrderId]);
    await writeAudit(db, actor, "reseller.sale.create", "reseller_sale", saleId, null, { grossTotalArs, commissionArs, netDueArs });
  });
  return (await listResellerSales(db, actor.businessId, actor.id)).find((sale) => sale.id === saleId)!;
}

export async function cancelResellerSale(db: PGlite, saleId: string, actor: AuthenticatedUser): Promise<ResellerDashboard> {
  let resellerUserId = "";
  await inventoryTransaction(db, async (db) => {
    const saleResult = await db.query<Record<string, unknown>>("select * from reseller_sales where id = $1 and business_id = $2 for update", [saleId, actor.businessId]);
    const sale = saleResult.rows[0];
    if (!sale) throw new Error("Venta de revendedor no encontrada.");
    if (sale.status === "cancelled") throw new Error("La venta ya estaba anulada.");
    resellerUserId = String(sale.reseller_user_id);
    const items = await db.query<Record<string, unknown>>("select inventory_item_id, quantity from reseller_sale_items where sale_id = $1", [saleId]);
    for (const item of items.rows) {
      await db.query("update inventory_items set quantity_on_hand = quantity_on_hand + $1, updated_at = now() where id = $2 and business_id = $3", [item.quantity, item.inventory_item_id, actor.businessId]);
      await db.query("update reseller_stock_assignments set quantity_sold = quantity_sold - $1, updated_at = now() where business_id = $2 and reseller_user_id = $3 and inventory_item_id = $4", [item.quantity, actor.businessId, resellerUserId, item.inventory_item_id]);
      await db.query(`insert into inventory_movements (id,business_id,inventory_item_id,movement_type,quantity_delta,reference_type,reference_id,idempotency_key,note,created_by) values ($1,$2,$3,'reseller_sale_cancel',$4,'reseller_sale',$5,$6,'Anulacion de venta de revendedor',$7)`, [crypto.randomUUID(), actor.businessId, item.inventory_item_id, item.quantity, saleId, `reseller-sale-cancel-${saleId}-${item.inventory_item_id}`, actor.id]);
      await db.query(`insert into reseller_stock_events (id,business_id,reseller_user_id,inventory_item_id,event_type,quantity,reference_type,reference_id,created_by) values ($1,$2,$3,$4,'sale_cancel',$5,'reseller_sale',$6,$7)`, [crypto.randomUUID(), actor.businessId, resellerUserId, item.inventory_item_id, item.quantity, saleId, actor.id]);
    }
    await db.query("update reseller_sales set status = 'cancelled', cancelled_at = now(), cancelled_by = $1 where id = $2", [actor.id, saleId]);
    await writeAudit(db, actor, "reseller.sale.cancel", "reseller_sale", saleId, sale, { status: "cancelled" });
  });
  return getResellerDashboard(db, resellerUserId, actor.businessId);
}

export async function createResellerSettlement(db: PGlite, resellerUserId: string, amountArs: number, note: string, actor: AuthenticatedUser): Promise<ResellerDashboard> {
  if (!Number.isFinite(amountArs) || amountArs <= 0) throw new Error("El importe rendido debe ser mayor a cero.");
  const dashboard = await getResellerDashboard(db, resellerUserId, actor.businessId);
  if (amountArs > dashboard.summary.outstandingArs) throw new Error("La rendicion supera el saldo pendiente.");
  await db.query(`insert into reseller_settlements (id,business_id,reseller_user_id,amount_ars,note,created_by) values ($1,$2,$3,$4,$5,$6)`, [crypto.randomUUID(), actor.businessId, resellerUserId, amountArs, note.trim(), actor.id]);
  await writeAudit(db, actor, "reseller.settlement.create", "reseller", resellerUserId, null, { amountArs, note });
  return getResellerDashboard(db, resellerUserId, actor.businessId);
}

export async function getDefaultOperationalUser(db: PGlite): Promise<AuthenticatedUser> {
  const result = await db.query<Record<string, unknown>>(`
    select id, business_id, display_name, email
    from app_users
    where business_id = $1 and display_name = 'Sistema local'
    limit 1
  `, [demoBusinessId]);
  const row = result.rows[0];
  if (!row) throw new Error("No se encontro el usuario operativo local");
  return {
    id: String(row.id),
    businessId: String(row.business_id),
    displayName: String(row.display_name),
    email: String(row.email || "")
  };
}

export async function getHealth(db: PGlite) {
  const result = await db.query<{ slug: string; name: string }>("select slug, name from businesses limit 1");
  const driver = getOperationalDatabaseDriver(db);
  return {
    ok: true,
    service: "ultimoturno-new-api",
    mode: driver === "postgres" ? "postgresql" : "pglite-postgresql",
    business: result.rows[0]?.slug || "sin-negocio",
    businessName: result.rows[0]?.name || "Sin negocio"
  };
}

export async function replacePriceChartingCache(db: PGlite, input: {
  category: string;
  sourceHash: string;
  rowsReceived: number;
  rowsSkipped: number;
  rows: PriceChartingCacheInput[];
  pruneMissing?: boolean;
  startedAt?: string;
}): Promise<PriceChartingCacheStatus> {
  if (!input.rows.length) throw new Error("El cache de PriceCharting no contiene filas validas.");
  const runId = crypto.randomUUID();
  const uniqueRows = [...new Map(input.rows.map((row) => [row.priceChartingId, row])).values()];
  const duplicateRows = input.rows.length - uniqueRows.length;

  await inventoryTransaction(db, async (db) => {
    await db.query(`
      insert into pricecharting_cache_runs (
        id, category, status, rows_received, rows_imported, rows_skipped,
        source_hash, started_at, completed_at
      ) values ($1, $2, 'completed', $3, $4, $5, $6, $7::timestamptz, clock_timestamp())
    `, [runId, input.category, input.rowsReceived, uniqueRows.length, input.rowsSkipped + duplicateRows, input.sourceHash, input.startedAt || new Date().toISOString()]);

    for (let offset = 0; offset < uniqueRows.length; offset += 10000) {
      const chunk = uniqueRows.slice(offset, offset + 10000).map((row) => ({
        price_charting_id: row.priceChartingId,
        canonical_url: row.canonicalUrl,
        source_url: row.sourceUrl,
        product_name: row.productName,
        normalized_name: row.normalizedName,
        expansion_name: row.expansionName,
        normalized_expansion: row.normalizedExpansion,
        card_number: row.cardNumber,
        loose_price_usd: row.loosePriceUsd,
        image_url: row.imageUrl,
        language_group: row.languageGroup || inferLanguageGroup(row.expansionName, row.productName, row.canonicalUrl),
        search_key: row.searchKey
      }));
      await db.query(`
        insert into pricecharting_cache_entries (
          pricecharting_id, canonical_url, source_url, product_name,
          normalized_name, expansion_name, normalized_expansion, card_number,
          loose_price_usd, image_url, language_group, search_key, sync_run_id, imported_at
        )
        select
          source.price_charting_id, source.canonical_url, source.source_url, source.product_name,
          source.normalized_name, source.expansion_name, source.normalized_expansion, source.card_number,
          source.loose_price_usd, source.image_url, source.language_group, source.search_key, $2, now()
        from jsonb_to_recordset($1::jsonb) as source(
          price_charting_id text,
          canonical_url text,
          source_url text,
          product_name text,
          normalized_name text,
          expansion_name text,
          normalized_expansion text,
          card_number text,
          loose_price_usd numeric(12, 2),
          image_url text,
          language_group text,
          search_key text
        )
        on conflict (pricecharting_id) do update set
          canonical_url = excluded.canonical_url,
          source_url = excluded.source_url,
          product_name = excluded.product_name,
          normalized_name = excluded.normalized_name,
          expansion_name = excluded.expansion_name,
          normalized_expansion = excluded.normalized_expansion,
          card_number = excluded.card_number,
          loose_price_usd = excluded.loose_price_usd,
          image_url = excluded.image_url,
          language_group = excluded.language_group,
          search_key = excluded.search_key,
          sync_run_id = excluded.sync_run_id,
          imported_at = now()
        where (
          pricecharting_cache_entries.canonical_url,
          pricecharting_cache_entries.source_url,
          pricecharting_cache_entries.product_name,
          pricecharting_cache_entries.normalized_name,
          pricecharting_cache_entries.expansion_name,
          pricecharting_cache_entries.normalized_expansion,
          pricecharting_cache_entries.card_number,
          pricecharting_cache_entries.loose_price_usd,
          pricecharting_cache_entries.image_url,
          pricecharting_cache_entries.language_group,
          pricecharting_cache_entries.search_key
        ) is distinct from (
          excluded.canonical_url,
          excluded.source_url,
          excluded.product_name,
          excluded.normalized_name,
          excluded.expansion_name,
          excluded.normalized_expansion,
          excluded.card_number,
          excluded.loose_price_usd,
          excluded.image_url,
          excluded.language_group,
          excluded.search_key
        )
      `, [JSON.stringify(chunk), runId]);
    }

    if (input.pruneMissing !== false) {
      await db.query(`
        delete from pricecharting_cache_entries existing
        where not exists (
          select 1
          from jsonb_array_elements_text($1::jsonb) source(price_charting_id)
          where source.price_charting_id = existing.pricecharting_id
        )
          -- TCGCSV-seeded rows and cards referenced by stock carry catalog links (cascade to card_index_entries).
          and existing.pricecharting_id not like 'tcgcsv-%'
          and not exists (select 1 from external_identifiers ei where ei.external_id = existing.pricecharting_id)
          and not exists (select 1 from inventory_folder_entries fe where fe.pricecharting_id = existing.pricecharting_id)
      `, [JSON.stringify(uniqueRows.map((row) => row.priceChartingId))]);
    }
    await db.query("update pricecharting_cache_runs set completed_at = clock_timestamp() where id = $1", [runId]);
  });

  return getPriceChartingCacheStatus(db);
}

export async function recordPriceChartingCacheFailure(db: PGlite, input: {
  category: string;
  errorMessage: string;
  startedAt?: string;
}): Promise<void> {
  await db.query(`
    insert into pricecharting_cache_runs (
      id, category, status, error_message, started_at, completed_at
    ) values ($1, $2, 'failed', $3, $4::timestamptz, clock_timestamp())
  `, [crypto.randomUUID(), input.category, input.errorMessage.slice(0, 1000), input.startedAt || new Date().toISOString()]);
}

export async function getPriceChartingCacheStatus(db: PGlite): Promise<PriceChartingCacheStatus> {
  const counts = await db.query<{ total_entries: number; priced_entries: number }>(`
    select count(*)::integer as total_entries,
      count(*) filter (where loose_price_usd is not null)::integer as priced_entries
    from pricecharting_cache_entries
  `);
  const runs = await db.query<Record<string, unknown>>(`
    select id, category, status, rows_received, rows_imported, rows_skipped,
      error_message, started_at, completed_at
    from pricecharting_cache_runs
    order by completed_at desc
    limit 1
  `);
  const row = runs.rows[0];
  return {
    totalEntries: Number(counts.rows[0]?.total_entries || 0),
    pricedEntries: Number(counts.rows[0]?.priced_entries || 0),
    lastRun: row ? {
      id: String(row.id),
      category: String(row.category),
      status: String(row.status) as "completed" | "failed",
      rowsReceived: Number(row.rows_received || 0),
      rowsImported: Number(row.rows_imported || 0),
      rowsSkipped: Number(row.rows_skipped || 0),
      errorMessage: String(row.error_message || ""),
      startedAt: String(row.started_at),
      completedAt: String(row.completed_at)
    } : null
  };
}

export async function replaceTcgplayerPriceCache(db: PGlite, input: {
  source: string;
  categoryId: string;
  sourceVersion: string;
  groupsSeen: number;
  rowsReceived: number;
  rowsSkipped: number;
  rows: TcgplayerPriceCacheInput[];
  startedAt?: string;
}): Promise<TcgplayerPriceCacheStatus> {
  const runId = crypto.randomUUID();
  const validRows = input.rows
    .map((row) => ({
      ...row,
      tcgplayerProductId: String(row.tcgplayerProductId || "").trim(),
      subTypeName: String(row.subTypeName || "").trim()
    }))
    .filter((row) => row.tcgplayerProductId && row.subTypeName);
  const uniqueRows = [...new Map(validRows.map((row) => [`${row.tcgplayerProductId}\u0000${row.subTypeName.toLowerCase()}`, row])).values()];
  if (!uniqueRows.length) throw new Error("TCGplayer no contiene filas validas; se conservan los precios anteriores.");
  const duplicateRows = validRows.length - uniqueRows.length;
  const invalidRows = input.rows.length - validRows.length;

  await inventoryTransaction(db, async (db) => {
    await db.query(`
      insert into tcgplayer_price_cache_runs (
        id, source, category_id, source_version, status, groups_seen,
        rows_received, rows_imported, rows_skipped, started_at, completed_at
      ) values ($1, $2, $3, $4, 'completed', $5, $6, $7, $8, $9::timestamptz, clock_timestamp())
    `, [
      runId,
      input.source,
      input.categoryId,
      input.sourceVersion,
      input.groupsSeen,
      input.rowsReceived,
      uniqueRows.length,
      input.rowsSkipped + duplicateRows + invalidRows,
      input.startedAt || new Date().toISOString()
    ]);

    for (let offset = 0; offset < uniqueRows.length; offset += 250) {
      const chunk = uniqueRows.slice(offset, offset + 250);
      const params: unknown[] = [];
      const values = chunk.map((row, index) => {
        const base = index * 9;
        params.push(
          row.tcgplayerProductId,
          row.subTypeName,
          row.lowPriceUsd,
          row.midPriceUsd,
          row.highPriceUsd,
          row.marketPriceUsd,
          row.directLowPriceUsd,
          row.sourceGroupId,
          runId
        );
        return `(${Array.from({ length: 9 }, (_, parameter) => `$${base + parameter + 1}`).join(", ")}, now())`;
      }).join(",\n");
      await db.query(`
        insert into tcgplayer_price_cache_entries (
          tcgplayer_product_id, sub_type_name, low_price_usd, mid_price_usd,
          high_price_usd, market_price_usd, direct_low_price_usd,
          source_group_id, sync_run_id, imported_at
        ) values ${values}
        on conflict (tcgplayer_product_id, sub_type_name) do update set
          low_price_usd = excluded.low_price_usd,
          mid_price_usd = excluded.mid_price_usd,
          high_price_usd = excluded.high_price_usd,
          market_price_usd = excluded.market_price_usd,
          direct_low_price_usd = excluded.direct_low_price_usd,
          source_group_id = excluded.source_group_id,
          sync_run_id = excluded.sync_run_id,
          imported_at = now()
      `, params);
    }

    await db.query("delete from tcgplayer_price_cache_entries where sync_run_id <> $1", [runId]);
    await db.query("update tcgplayer_price_cache_runs set completed_at = clock_timestamp() where id = $1", [runId]);
  });

  return getTcgplayerPriceCacheStatus(db);
}

export async function recordTcgplayerPriceCacheFailure(db: PGlite, input: {
  source: string;
  categoryId: string;
  sourceVersion?: string;
  errorMessage: string;
  startedAt?: string;
}): Promise<void> {
  await db.query(`
    insert into tcgplayer_price_cache_runs (
      id, source, category_id, source_version, status, error_message, started_at, completed_at
    ) values ($1, $2, $3, $4, 'failed', $5, $6::timestamptz, clock_timestamp())
  `, [crypto.randomUUID(), input.source, input.categoryId, input.sourceVersion || "", input.errorMessage.slice(0, 1000), input.startedAt || new Date().toISOString()]);
}

export async function recordTcgplayerPriceCacheSkipped(db: PGlite, input: {
  source: string;
  categoryId: string;
  sourceVersion: string;
  reason: string;
}): Promise<TcgplayerPriceCacheStatus> {
  await db.query(`
    insert into tcgplayer_price_cache_runs (
      id, source, category_id, source_version, status, error_message, started_at, completed_at
    ) values ($1, $2, $3, $4, 'skipped', $5, now(), now())
  `, [crypto.randomUUID(), input.source, input.categoryId, input.sourceVersion, input.reason.slice(0, 1000)]);
  return getTcgplayerPriceCacheStatus(db);
}

export async function getLatestTcgplayerPriceSourceVersion(db: PGlite, source = "tcgcsv", categoryId = "3"): Promise<string> {
  const result = await db.query<{ source_version: string }>(`
    select source_version
    from tcgplayer_price_cache_runs
    where source = $1 and category_id = $2 and status = 'completed' and coalesce(source_version, '') <> ''
    order by completed_at desc
    limit 1
  `, [source, categoryId]);
  return String(result.rows[0]?.source_version || "");
}

export async function getTcgplayerPriceCacheStatus(db: PGlite): Promise<TcgplayerPriceCacheStatus> {
  const counts = await db.query<Record<string, unknown>>(`
    select
      count(*)::integer as total_entries,
      count(*) filter (
        where low_price_usd is not null
          or mid_price_usd is not null
          or high_price_usd is not null
          or market_price_usd is not null
          or direct_low_price_usd is not null
      )::integer as priced_entries,
      count(distinct tcgplayer_product_id)::integer as product_entries,
      count(distinct tcgplayer_product_id) filter (
        where exists (
          select 1 from card_index_entries cie
          where cie.tcgplayer_product_id = tcgplayer_price_cache_entries.tcgplayer_product_id
        )
      )::integer as linked_product_entries
    from tcgplayer_price_cache_entries
  `);
  const linkedCards = await db.query<{ linked_card_index_entries: number }>(`
    select count(*)::integer as linked_card_index_entries
    from card_index_entries cie
    where coalesce(cie.tcgplayer_product_id, '') <> ''
      and exists (
        select 1 from tcgplayer_price_cache_entries tpce
        where tpce.tcgplayer_product_id = cie.tcgplayer_product_id
      )
  `);
  const runs = await db.query<Record<string, unknown>>(`
    select id, source, category_id, source_version, status, groups_seen,
      rows_received, rows_imported, rows_skipped, error_message, started_at, completed_at
    from tcgplayer_price_cache_runs
    order by completed_at desc
    limit 1
  `);
  const row = counts.rows[0] || {};
  const run = runs.rows[0];
  return {
    totalEntries: Number(row.total_entries || 0),
    pricedEntries: Number(row.priced_entries || 0),
    productEntries: Number(row.product_entries || 0),
    linkedProductEntries: Number(row.linked_product_entries || 0),
    linkedCardIndexEntries: Number(linkedCards.rows[0]?.linked_card_index_entries || 0),
    lastRun: run ? {
      id: String(run.id),
      source: String(run.source || ""),
      categoryId: String(run.category_id || ""),
      sourceVersion: String(run.source_version || ""),
      status: String(run.status || "failed") as "completed" | "failed" | "skipped",
      groupsSeen: Number(run.groups_seen || 0),
      rowsReceived: Number(run.rows_received || 0),
      rowsImported: Number(run.rows_imported || 0),
      rowsSkipped: Number(run.rows_skipped || 0),
      errorMessage: String(run.error_message || ""),
      startedAt: String(run.started_at),
      completedAt: String(run.completed_at)
    } : null
  };
}

export async function listCoolstuffPriceTargets(db: PGlite, businessId: string, options: { limit?: number; refreshHours?: number } = {}): Promise<{ targets: CoolstuffPriceTarget[]; status: CoolstuffPriceStatus }> {
  const limit = Math.max(1, Math.min(100, Math.floor(options.limit || 20)));
  const refreshHours = Math.max(6, Math.min(24 * 30, Math.floor(options.refreshHours || 24)));
  const result = await db.query<Record<string, unknown>>(`
    select * from (
    select distinct on (pc_identifier.external_id, v.condition, v.finish)
      pc_identifier.external_id as pricecharting_id,
      p.name,
      p.expansion,
      p.card_number,
      v.condition,
      v.finish,
      ii.quantity_on_hand,
      coalesce(cpc.status, '') as last_status,
      cpc.last_attempt_at
    from inventory_items ii
    join card_products p on p.id = ii.product_id
    join card_variants v on v.id = ii.variant_id
    join lateral (
      select ei.external_id
      from external_identifiers ei
      join external_sources es on es.id = ei.source_id
      where ei.business_id = ii.business_id
        and es.name = 'pricecharting'
        and (ei.product_id = p.id or ei.variant_id = v.id)
      order by case when ei.variant_id = v.id then 0 else 1 end, ei.id
      limit 1
    ) pc_identifier on true
    join pricecharting_cache_entries pce on pce.pricecharting_id = pc_identifier.external_id
      -- CoolStuff only sells English cards; skip stock whose PriceCharting entry is a Japanese or Chinese print.
      and coalesce(pce.language_group, 'english') = 'english'
    left join coolstuff_price_cache cpc
      on cpc.pricecharting_id = pc_identifier.external_id
      and lower(cpc.condition) = lower(v.condition)
      and lower(cpc.finish) = lower(v.finish)
    where ii.business_id = $1
      and ii.active = true
      and ii.quantity_on_hand > 0
      and lower(v.language) in ('en', 'english')
      and (
        cpc.pricecharting_id is null
        or case
          when cpc.status = 'matched' then cpc.updated_at < now() - ($3::text || ' hours')::interval and cpc.next_attempt_at <= now()
          else cpc.next_attempt_at <= now()
        end
      )
    order by pc_identifier.external_id, v.condition, v.finish,
      ii.quantity_on_hand desc, cpc.last_attempt_at nulls first
    ) due
    -- Oldest day first, then one set at a time so each CoolStuff set download serves many cards.
    order by due.last_attempt_at::date nulls first, due.expansion, due.card_number
    limit $2
  `, [businessId, limit, refreshHours]);
  return {
    targets: result.rows.map((row) => ({
      priceChartingId: String(row.pricecharting_id || ""),
      name: String(row.name || ""),
      expansion: String(row.expansion || ""),
      number: String(row.card_number || ""),
      condition: String(row.condition || "NM"),
      finish: String(row.finish || "normal"),
      quantityOnHand: Number(row.quantity_on_hand || 0),
      lastStatus: String(row.last_status || ""),
      lastAttemptAt: row.last_attempt_at ? String(row.last_attempt_at) : ""
    })),
    status: await getCoolstuffPriceStatus(db)
  };
}

export async function recordCoolstuffPriceObservation(db: PGlite, input: CoolstuffPriceObservation): Promise<void> {
  const priceChartingId = String(input.priceChartingId || "").trim();
  if (!priceChartingId) throw new Error("Falta PriceCharting ID para guardar el precio CoolStuff.");
  const status = input.status;
  const priceUsd = optionalNumber(input.priceUsd) ?? null;
  if (status === "matched" && (!(priceUsd && priceUsd > 0) || !isAllowedCoolstuffUrl(input.coolstuffUrl || ""))) {
    throw new Error("Una coincidencia CoolStuff requiere precio USD positivo y URL publica de coolstuffinc.com.");
  }
  const retryHours = status === "matched" ? 24 : status === "not_found" ? 24 * 7 : status === "ambiguous" ? 24 * 3 : 2;
  await inventoryTransaction(db, async (db) => {
    await db.query(`
      insert into coolstuff_price_cache (
        pricecharting_id, condition, finish, status, coolstuff_url,
        product_name, expansion_name, card_number, source_condition,
        price_usd, quantity, confidence, error_message,
        last_attempt_at, next_attempt_at, updated_at
      ) values (
        $1, $2, $3, $4, $5, $6, $7, $8, $9,
        $10, $11, $12, $13, now(), now() + ($14::text || ' hours')::interval, now()
      )
      on conflict (pricecharting_id, condition, finish) do update set
        status = case when excluded.status = 'matched' then 'matched' when coolstuff_price_cache.status = 'matched' then 'matched' else excluded.status end,
        coolstuff_url = case when excluded.status = 'matched' then excluded.coolstuff_url else coolstuff_price_cache.coolstuff_url end,
        product_name = case when excluded.status = 'matched' then excluded.product_name else coolstuff_price_cache.product_name end,
        expansion_name = case when excluded.status = 'matched' then excluded.expansion_name else coolstuff_price_cache.expansion_name end,
        card_number = case when excluded.status = 'matched' then excluded.card_number else coolstuff_price_cache.card_number end,
        source_condition = case when excluded.status = 'matched' then excluded.source_condition else coolstuff_price_cache.source_condition end,
        price_usd = case when excluded.status = 'matched' then excluded.price_usd else coolstuff_price_cache.price_usd end,
        quantity = case when excluded.status = 'matched' then excluded.quantity else coolstuff_price_cache.quantity end,
        confidence = greatest(coolstuff_price_cache.confidence, excluded.confidence),
        error_message = excluded.error_message,
        last_attempt_at = now(),
        next_attempt_at = excluded.next_attempt_at,
        updated_at = case when excluded.status = 'matched' then now() else coolstuff_price_cache.updated_at end
    `, [
      priceChartingId,
      String(input.condition || "NM"),
      String(input.finish || "normal"),
      status,
      String(input.coolstuffUrl || ""),
      String(input.productName || ""),
      String(input.expansionName || ""),
      String(input.cardNumber || ""),
      String(input.sourceCondition || ""),
      priceUsd,
      Math.max(0, Math.floor(Number(input.quantity || 0))),
      Math.max(0, Math.min(100, Math.floor(Number(input.confidence || 0)))),
      String(input.errorMessage || "").slice(0, 1000),
      retryHours
    ]);
    if (status === "matched") {
      await db.query(`
        update card_index_entries
        set coolstuff_url = $2, last_verified_at = now(), updated_at = now()
        where pricecharting_id = $1
      `, [priceChartingId, String(input.coolstuffUrl || "")]);
    }
  });
}

export async function getCoolstuffPriceStatus(db: PGlite): Promise<CoolstuffPriceStatus> {
  const result = await db.query<Record<string, unknown>>(`
    select
      count(*)::integer as total_entries,
      count(*) filter (where status = 'matched' and price_usd > 0)::integer as matched_entries,
      count(*) filter (where status = 'not_found')::integer as not_found_entries,
      count(*) filter (where status = 'ambiguous')::integer as ambiguous_entries,
      count(*) filter (where status = 'failed')::integer as failed_entries,
      count(*) filter (where updated_at < now() - interval '24 hours')::integer as stale_entries,
      max(last_attempt_at) as last_attempt_at
    from coolstuff_price_cache
  `);
  const row = result.rows[0] || {};
  return {
    totalEntries: Number(row.total_entries || 0),
    matchedEntries: Number(row.matched_entries || 0),
    notFoundEntries: Number(row.not_found_entries || 0),
    ambiguousEntries: Number(row.ambiguous_entries || 0),
    failedEntries: Number(row.failed_entries || 0),
    staleEntries: Number(row.stale_entries || 0),
    lastAttemptAt: row.last_attempt_at ? String(row.last_attempt_at) : ""
  };
}

export async function getCoolstuffPriceQuote(db: PGlite, input: {
  priceChartingId: string;
  condition?: string;
  finish?: string;
}): Promise<CoolstuffPriceQuote> {
  const priceChartingId = String(input.priceChartingId || "").trim();
  if (!priceChartingId) throw new Error("Falta PriceCharting ID para consultar CoolStuff.");
  const identity = await db.query<{ product_name: string; card_number: string }>(`
    select product_name, card_number
    from pricecharting_cache_entries
    where pricecharting_id = $1
    limit 1
  `, [priceChartingId]);
  if (!identity.rows[0]) throw new Error("La carta no existe en el catalogo PriceCharting.");
  const quote = await db.query<Record<string, unknown>>(`
    select status, price_usd, coolstuff_url, confidence, source_condition, updated_at
    from coolstuff_price_cache
    where pricecharting_id = $1
      and lower(condition) = lower($2)
      and lower(finish) = lower($3)
    limit 1
  `, [priceChartingId, String(input.condition || "NM"), String(input.finish || "normal")]);
  const row = quote.rows[0];
  const query = [cleanPriceChartingProductName(identity.rows[0].product_name), identity.rows[0].card_number]
    .filter(Boolean)
    .join(" - ");
  const searchUrl = new URL("https://www.coolstuffinc.com/main_search.php");
  searchUrl.searchParams.set("pa", "searchOnName");
  searchUrl.searchParams.set("page", "1");
  searchUrl.searchParams.set("q", query);
  searchUrl.searchParams.set("resultsPerPage", "25");
  return {
    priceChartingId,
    status: row ? String(row.status || "missing") as CoolstuffPriceQuote["status"] : "missing",
    priceUsd: optionalNumber(row?.price_usd) ?? null,
    url: String(row?.coolstuff_url || ""),
    searchUrl: searchUrl.toString(),
    confidence: Number(row?.confidence || 0),
    sourceCondition: String(row?.source_condition || ""),
    updatedAt: row?.updated_at ? String(row.updated_at) : ""
  };
}

function isAllowedCoolstuffUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "coolstuffinc.com" || url.hostname === "www.coolstuffinc.com");
  } catch {
    return false;
  }
}

export async function refreshCardIndexFromPriceChartingBatch(db: PGlite, options: {
  afterId?: string;
  limit?: number;
} = {}): Promise<CardIndexPriceChartingBatchResult> {
  let lastId = String(options.afterId || "");
  const limit = Math.max(1, Math.min(5000, Math.floor(options.limit || 1000)));
  let processed = 0;
  let complete = false;
  while (processed < limit) {
    const chunkLimit = Math.min(500, limit - processed);
    const rows = await db.query<Record<string, unknown>>(`
      select
        pce.pricecharting_id,
        pce.product_name,
        pce.normalized_name,
        pce.expansion_name,
        pce.normalized_expansion,
        pce.card_number,
        pce.language_group,
        pce.canonical_url,
        coalesce(nullif(pic.public_url, ''), nullif(tcg_image.image_url, ''), nullif(pic.source_image_url, ''), nullif(pce.image_url, '')) as image_url
      from pricecharting_cache_entries pce
      left join pricecharting_image_cache pic using (pricecharting_id)
      left join lateral (
        select cie.image_url
        from card_index_entries cie
        where cie.pricecharting_id like 'tcgcsv-%'
          and coalesce(cie.image_url, '') <> ''
          and cie.language_group = pce.language_group
          and cie.normalized_expansion = pce.normalized_expansion
          and regexp_replace(lower(split_part(coalesce(cie.card_number, ''), '/', 1)), '^0+', '') =
              regexp_replace(lower(split_part(coalesce(pce.card_number, ''), '/', 1)), '^0+', '')
        order by cie.updated_at desc
        limit 1
      ) tcg_image on true
      where pce.pricecharting_id > $1
      order by pce.pricecharting_id
      limit $2
    `, [lastId, chunkLimit]);
    const chunk = rows.rows;
    if (!chunk.length) {
      complete = true;
      break;
    }
    const params: unknown[] = [];
    const values = chunk.map((row, index) => {
      const base = index * 12;
      const imageUrl = String(row.image_url || "");
      const languageGroup = inferLanguageGroup(String(row.expansion_name || ""), String(row.product_name || ""), String(row.canonical_url || ""), String(row.language_group || ""));
      params.push(
        crypto.randomUUID(),
        String(row.pricecharting_id || ""),
        String(row.product_name || ""),
        String(row.expansion_name || ""),
        String(row.card_number || ""),
        languageGroup,
        String(row.normalized_name || normalizeImportText(String(row.product_name || ""))),
        String(row.normalized_expansion || normalizeImportText(String(row.expansion_name || ""))),
        String(row.canonical_url || ""),
        imageUrl,
        imageUrl,
        imageUrl ? imageSourceForIndex(imageUrl) : ""
      );
      return `(${Array.from({ length: 12 }, (_, parameter) => `$${base + parameter + 1}`).join(", ")}, now(), now())`;
    }).join(",\n");
    await db.query(`
      insert into card_index_entries (
        id, pricecharting_id, canonical_name, canonical_expansion, card_number,
        language_group, normalized_name, normalized_expansion, pricecharting_url, pricecharting_image_url,
        image_url, image_source, created_at, updated_at
      ) values ${values}
      on conflict (pricecharting_id) do update set
        canonical_name = excluded.canonical_name,
        canonical_expansion = excluded.canonical_expansion,
        card_number = excluded.card_number,
        language_group = excluded.language_group,
        normalized_name = excluded.normalized_name,
        normalized_expansion = excluded.normalized_expansion,
        pricecharting_url = excluded.pricecharting_url,
        pricecharting_image_url = excluded.pricecharting_image_url,
        image_url = coalesce(nullif(card_index_entries.image_url, ''), nullif(excluded.image_url, ''), ''),
        image_source = case
          when coalesce(card_index_entries.image_url, '') <> '' then card_index_entries.image_source
          else excluded.image_source
        end,
        updated_at = now()
    `, params);
    await upsertPriceChartingSourceLinks(db, chunk);
    lastId = String(chunk[chunk.length - 1].pricecharting_id || lastId);
    processed += chunk.length;
    if (chunk.length < chunkLimit) {
      complete = true;
      break;
    }
  }

  return {
    processed,
    nextAfterId: complete ? "" : lastId,
    complete,
    status: await getCardIndexStatus(db)
  };
}

export async function refreshCardIndexFromPriceCharting(db: PGlite): Promise<CardIndexStatus> {
  let afterId = "";
  for (;;) {
    const batch = await refreshCardIndexFromPriceChartingBatch(db, { afterId, limit: 5000 });
    if (batch.complete || !batch.nextAfterId) return batch.status;
    afterId = batch.nextAfterId;
  }
}

export async function getCardIndexStatus(db: PGlite): Promise<CardIndexStatus> {
  const counts = await db.query<Record<string, unknown>>(`
    select
      count(*)::integer as total_entries,
      count(*) filter (where coalesce(pricecharting_id, '') <> '')::integer as pricecharting_entries,
      count(*) filter (where coalesce(tcgplayer_product_id, '') <> '')::integer as tcgplayer_linked_entries,
      count(*) filter (where coalesce(coolstuff_url, '') <> '')::integer as coolstuff_linked_entries,
      count(*) filter (where coalesce(image_url, '') <> '')::integer as image_linked_entries,
      count(*) filter (where match_status = 'matched')::integer as matched_entries,
      count(*) filter (where match_status = 'weak_match')::integer as weak_match_entries,
      count(*) filter (where match_status = 'conflict')::integer as conflict_entries,
      count(*) filter (where match_status = 'pricecharting_only')::integer as pricecharting_only_entries
    from card_index_entries
  `);
  const runs = await db.query<Record<string, unknown>>(`
    select source, status, rows_seen, rows_matched, rows_weak, rows_conflict, error_message, completed_at
    from card_index_sync_runs
    order by completed_at desc
    limit 1
  `);
  const row = counts.rows[0] || {};
  const run = runs.rows[0];
  return {
    totalEntries: Number(row.total_entries || 0),
    priceChartingEntries: Number(row.pricecharting_entries || 0),
    tcgplayerLinkedEntries: Number(row.tcgplayer_linked_entries || 0),
    coolstuffLinkedEntries: Number(row.coolstuff_linked_entries || 0),
    imageLinkedEntries: Number(row.image_linked_entries || 0),
    matchedEntries: Number(row.matched_entries || 0),
    weakMatchEntries: Number(row.weak_match_entries || 0),
    conflictEntries: Number(row.conflict_entries || 0),
    priceChartingOnlyEntries: Number(row.pricecharting_only_entries || 0),
    lastRun: run ? {
      source: String(run.source || ""),
      status: String(run.status || "failed") as "completed" | "failed",
      rowsSeen: Number(run.rows_seen || 0),
      rowsMatched: Number(run.rows_matched || 0),
      rowsWeak: Number(run.rows_weak || 0),
      rowsConflict: Number(run.rows_conflict || 0),
      errorMessage: String(run.error_message || ""),
      completedAt: String(run.completed_at)
    } : null
  };
}

export async function listCardIndex(db: PGlite, query = "", limit = 50, filter = "all", languageGroup = "all"): Promise<{ entries: CardIndexEntry[]; status: CardIndexStatus }> {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const parsedQuery = parseSearchQuery(query);
  const safeLanguageGroup = normalizeLanguageGroupFilter(languageGroup);
  const params: unknown[] = [];
  const clauses: string[] = [];
  if (safeLanguageGroup !== "all") {
    params.push(safeLanguageGroup);
    clauses.push(`language_group = $${params.length}`);
  }
  if (filter === "matched") clauses.push("match_status = 'matched'");
  else if (filter === "weak_match") clauses.push("match_status = 'weak_match'");
  else if (filter === "conflict") clauses.push("match_status = 'conflict'");
  else if (filter === "pricecharting_only") clauses.push("match_status = 'pricecharting_only'");
  else if (filter === "missing_tcg") clauses.push("coalesce(tcgplayer_url, '') = ''");
  else if (filter === "missing_image") clauses.push("coalesce(image_url, '') = ''");
  else if (filter === "approved") clauses.push("review_status = 'approved'");
  else if (filter === "rejected") clauses.push("review_status = 'rejected'");
  else if (filter === "manual") clauses.push("review_status = 'manual'");
  else if (filter === "pending_review") clauses.push("(review_status = 'pending' and match_status in ('weak_match', 'conflict'))");
  for (const token of parsedQuery.textTokens) {
    const variantClauses = searchTokenVariants(token).map((variant) => {
      params.push(`%${variant}%`);
      const placeholder = `$${params.length}`;
      return `(normalized_name like ${placeholder} or normalized_expansion like ${placeholder} or lower(pricecharting_id) like ${placeholder} or lower(tcgplayer_product_id) like ${placeholder})`;
    });
    clauses.push(`(${variantClauses.join(" or ")})`);
  }
  for (const token of parsedQuery.numberTokens) {
    params.push(token, `%${token}%`);
    const exact = `$${params.length - 1}`;
    const fuzzy = `$${params.length}`;
    clauses.push(`(regexp_replace(lower(split_part(card_number, '/', 1)), '^0+', '') = ${exact} or lower(regexp_replace(card_number, '[^a-z0-9]+', '', 'g')) like ${fuzzy})`);
  }
  const whereSql = clauses.length ? `where ${clauses.join(" and ")}` : "";
  params.push(safeLimit);
  const result = await db.query<Record<string, unknown>>(`
    select *
    from card_index_entries
    ${whereSql}
    order by
      case
        when match_status = 'conflict' then 0
        when match_status = 'weak_match' then 1
        when coalesce(tcgplayer_url, '') = '' then 2
        when coalesce(image_url, '') = '' then 3
        else 4
      end,
      match_confidence desc, canonical_name, canonical_expansion, card_number
    limit $${params.length}
  `, params);
  return {
    entries: result.rows.map(mapCardIndexRow),
    status: await getCardIndexStatus(db)
  };
}

export async function recordCardIndexFailure(db: PGlite, source: string, errorMessage: string): Promise<void> {
  await db.query(`
    insert into card_index_sync_runs (
      id, source, status, error_message, started_at, completed_at
    ) values ($1, $2, 'failed', $3, now(), now())
  `, [crypto.randomUUID(), source, errorMessage.slice(0, 1000)]);
}

export async function reviewCardIndexEntry(db: PGlite, cardIndexId: string, input: {
  action: "approve" | "reject" | "manual";
  tcgplayerProductId?: string;
  tcgplayerUrl?: string;
  imageUrl?: string;
  note?: string;
}): Promise<CardIndexEntry> {
  const current = await db.query<Record<string, unknown>>("select * from card_index_entries where id = $1 limit 1", [cardIndexId]);
  if (!current.rows[0]) throw new Error("Entrada de indice no encontrada.");
  const action = input.action;
  const note = String(input.note || "").trim().slice(0, 1000);
  if (action === "approve") {
    await db.query(`
      update card_index_entries
      set review_status = 'approved',
        review_note = $2,
        reviewed_at = now(),
        updated_at = now()
      where id = $1
    `, [cardIndexId, note]);
  } else if (action === "reject") {
    await db.query(`
      update card_index_entries
      set review_status = 'rejected',
        review_note = $2,
        reviewed_at = now(),
        updated_at = now()
      where id = $1
    `, [cardIndexId, note]);
  } else {
    const tcgplayerProductId = String(input.tcgplayerProductId || "").trim();
    const tcgplayerUrl = String(input.tcgplayerUrl || "").trim();
    const imageUrl = String(input.imageUrl || "").trim();
    await db.query(`
      update card_index_entries
      set review_status = 'manual',
        review_note = $2,
        reviewed_at = now(),
        updated_at = now(),
        match_status = 'manual',
        match_confidence = 100,
        tcgplayer_product_id = case when $3 <> '' then $3 else tcgplayer_product_id end,
        tcgplayer_url = case when $4 <> '' then $4 else tcgplayer_url end,
        tcgplayer_image_url = case when $5 <> '' then $5 else tcgplayer_image_url end,
        image_url = case when $5 <> '' then $5 else image_url end,
        image_source = case when $5 <> '' then 'manual' else image_source end,
        evidence_json = jsonb_set(
          coalesce(evidence_json, '{}'::jsonb),
          '{manual}',
          $6::jsonb,
          true
        )
      where id = $1
    `, [
      cardIndexId,
      note,
      tcgplayerProductId,
      tcgplayerUrl,
      imageUrl,
      JSON.stringify({ tcgplayerProductId, tcgplayerUrl, imageUrl, note, reviewedAt: new Date().toISOString() })
    ]);
    if (tcgplayerProductId || tcgplayerUrl || imageUrl) {
      await db.query(`
        insert into card_source_links (
          id, card_index_id, source, external_id, url, raw_name, raw_expansion,
          raw_number, raw_variant, image_url, confidence, evidence_json, created_at, updated_at
        )
        select $1, id, 'manual', $3, $4, canonical_name, canonical_expansion,
          card_number, '', $5, 100, $6::jsonb, now(), now()
        from card_index_entries
        where id = $2
        on conflict (card_index_id, source) do update set
          external_id = excluded.external_id,
          url = excluded.url,
          image_url = excluded.image_url,
          confidence = excluded.confidence,
          evidence_json = excluded.evidence_json,
          updated_at = now()
      `, [
        crypto.randomUUID(),
        cardIndexId,
        tcgplayerProductId,
        tcgplayerUrl,
        imageUrl,
        JSON.stringify({ note, reviewedAt: new Date().toISOString() })
      ]);
    }
  }
  const updated = await db.query<Record<string, unknown>>("select * from card_index_entries where id = $1 limit 1", [cardIndexId]);
  return mapCardIndexRow(updated.rows[0]);
}

export async function approveCardIndexEntriesByConfidence(db: PGlite, input: {
  minimumConfidence: number;
  note?: string;
}): Promise<{ approved: number; status: CardIndexStatus }> {
  const minimumConfidence = Math.max(0, Math.min(100, Math.floor(Number(input.minimumConfidence || 0))));
  const note = String(input.note || `Aprobado automaticamente por confianza >= ${minimumConfidence}%`).trim().slice(0, 1000);
  const result = await db.query<Record<string, unknown>>(`
    update card_index_entries
    set review_status = 'approved',
      review_note = $2,
      reviewed_at = now(),
      updated_at = now()
    where review_status = 'pending'
      and match_status in ('matched', 'weak_match')
      and match_confidence >= $1
      and coalesce(tcgplayer_url, '') <> ''
      and coalesce(pricecharting_url, '') <> ''
    returning id
  `, [minimumConfidence, note]);
  return {
    approved: result.rows.length,
    status: await getCardIndexStatus(db)
  };
}

export async function enrichCardIndexFromTcgCsv(db: PGlite, input: {
  groups: TcgCsvGroupInput[];
  products: TcgCsvProductInput[];
}): Promise<CardIndexTcgCsvResult> {
  const startedAt = new Date();
  const groupsById = new Map(input.groups.map((group) => [String(group.groupId), group]));
  const rows = await db.query<Record<string, unknown>>("select * from card_index_entries");
  const entries = rows.rows.map(mapCardIndexRow);
  const indexes = buildCardIndexLookup(entries);
  let rowsMatched = 0;
  let rowsWeak = 0;
  let rowsConflict = 0;
  let rowsSkipped = 0;

  for (const product of input.products) {
    const group = groupsById.get(String(product.groupId));
    if (!group) {
      rowsSkipped++;
      continue;
    }
    const number = primaryImportCardNumber(tcgCsvExtendedValue(product, "Number", "Card Number"));
    if (!number) {
      rowsSkipped++;
      continue;
    }
    const rawName = String(product.name || product.cleanName || "").trim();
    const rawExpansion = String(group.name || "").trim();
    if (!rawName || !rawExpansion) {
      rowsSkipped++;
      continue;
    }
    const groupExpansion = normalizeCardIndexExpansion(rawExpansion);
    const candidates = (indexes.byNumber.get(normalizeCardIndexNumber(number)) || [])
      .filter((entry) => {
        const entryExpansion = normalizeCardIndexExpansion(entry.canonicalExpansion);
        return entryExpansion === groupExpansion
          || entryExpansion.endsWith(groupExpansion)
          || groupExpansion.endsWith(entryExpansion)
          || nameTokenOverlap(entryExpansion, groupExpansion) >= 0.6;
      })
      .slice(0, 250);
    let best: { entry: CardIndexEntry; score: number; reasons: string[] } | null = null;
    for (const entry of candidates) {
      const scored = scoreTcgCsvCardIndexMatch(entry, product, group, number);
      if (!best || scored.score > best.score || (scored.score === best.score && cardIndexTcgCandidatePreference(entry) > cardIndexTcgCandidatePreference(best.entry))) {
        best = { entry, ...scored };
      }
    }
    if (!best || best.score < 72) {
      rowsSkipped++;
      continue;
    }
    const externalId = String(product.productId || "").trim();
    const currentTcgId = best.entry.tcgplayerProductId;
    const isConflict = !!currentTcgId && currentTcgId !== externalId;
    const matchStatus = isConflict ? "conflict" : best.score >= 86 ? "matched" : "weak_match";
    if (isConflict) rowsConflict++;
    else if (matchStatus === "matched") rowsMatched++;
    else rowsWeak++;
    await upsertCardIndexTcgplayerLink(db, best.entry.id, {
      product,
      group,
      number,
      confidence: best.score,
      matchStatus,
      reasons: best.reasons
    });
  }

  await db.query(`
    insert into card_index_sync_runs (
      id, source, status, rows_seen, rows_matched, rows_weak, rows_conflict,
      started_at, completed_at
    ) values ($1, 'tcgcsv', 'completed', $2, $3, $4, $5, $6, now())
  `, [crypto.randomUUID(), input.products.length, rowsMatched, rowsWeak, rowsConflict, startedAt.toISOString()]);

  return {
    status: await getCardIndexStatus(db),
    rowsSeen: input.products.length,
    rowsMatched,
    rowsWeak,
    rowsConflict,
    rowsSkipped
  };
}

export async function listPriceChartingCache(db: PGlite, query = "", limit = 50, languageGroup = "all"): Promise<{
  entries: PriceChartingCacheEntry[];
  status: PriceChartingCacheStatus;
}> {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const parsedQuery = parseSearchQuery(query);
  const safeLanguageGroup = normalizeLanguageGroupFilter(languageGroup);
  const params: unknown[] = [];
  const clauses: string[] = ["pce.pricecharting_id not like 'tcgcsv-%'"];
  if (safeLanguageGroup !== "all") {
    params.push(safeLanguageGroup);
    clauses.push(`pce.language_group = $${params.length}`);
  }
  for (const token of parsedQuery.textTokens) {
    const variantClauses = searchTokenVariants(token).map((variant) => {
      params.push(`%${variant}%`);
      const placeholder = `$${params.length}`;
      return `(pce.search_key like ${placeholder} or lower(pce.pricecharting_id) like ${placeholder})`;
    });
    clauses.push(`(${variantClauses.join(" or ")})`);
  }
  if (parsedQuery.numberTokens.length) {
    const numberClauses = parsedQuery.numberTokens.map((token) => {
      params.push(token, `%${token}%`);
      const exact = `$${params.length - 1}`;
      const fuzzy = `$${params.length}`;
      return `(regexp_replace(lower(split_part(pce.card_number, '/', 1)), '^0+', '') = ${exact} or lower(regexp_replace(pce.card_number, '[^a-z0-9]+', '', 'g')) like ${fuzzy} or lower(pce.pricecharting_id) like ${fuzzy})`;
    });
    clauses.push(`(${numberClauses.join(" or ")})`);
  }
  const whereSql = clauses.length ? `where ${clauses.join(" and ")}` : "";
  params.push(safeLimit);
  const limitPlaceholder = `$${params.length}`;
  const result = await db.query<Record<string, unknown>>(`
    select pce.pricecharting_id, pce.canonical_url, pce.source_url, pce.product_name,
      pce.normalized_name, pce.expansion_name, pce.normalized_expansion, pce.card_number,
      pce.language_group, loose_price_usd,
      coalesce(nullif(pic.public_url, ''), nullif(direct_cie.image_url, ''), nullif(tcg_match.image_url, ''), nullif(pic.source_image_url, ''), nullif(pce.image_url, '')) as image_url,
      coalesce(nullif(direct_cie.image_url, ''), nullif(tcg_match.image_url, ''), nullif(pic.source_image_url, ''), nullif(pce.image_url, '')) as fallback_image_url,
      tcg_price.tcgplayer_price_usd,
      tcg_price.tcgplayer_subtype,
      pce.search_key, pce.imported_at
    from pricecharting_cache_entries pce
    left join pricecharting_image_cache pic using (pricecharting_id)
    left join card_index_entries direct_cie on direct_cie.pricecharting_id = pce.pricecharting_id
    left join lateral (
      select cie.image_url, cie.tcgplayer_product_id
      from card_index_entries cie
      join pricecharting_cache_entries candidate_pce on candidate_pce.pricecharting_id = cie.pricecharting_id
      where cie.pricecharting_id <> pce.pricecharting_id
        and (coalesce(cie.image_url, '') <> '' or coalesce(cie.tcgplayer_product_id, '') <> '')
        and candidate_pce.language_group = pce.language_group
        and candidate_pce.normalized_expansion = pce.normalized_expansion
        and (
          case
            when lower(regexp_replace(split_part(coalesce(candidate_pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')) ~ '^[0-9]+$'
              then coalesce(nullif(ltrim(lower(regexp_replace(split_part(coalesce(candidate_pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')), '0'), ''), '0')
            else lower(regexp_replace(split_part(coalesce(candidate_pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g'))
          end
        ) = (
          case
            when lower(regexp_replace(split_part(coalesce(pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')) ~ '^[0-9]+$'
              then coalesce(nullif(ltrim(lower(regexp_replace(split_part(coalesce(pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')), '0'), ''), '0')
            else lower(regexp_replace(split_part(coalesce(pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g'))
          end
        )
        and regexp_replace(lower(candidate_pce.product_name), '\\s*\\[[^]]+\\]\\s*$', '') =
            regexp_replace(lower(pce.product_name), '\\s*\\[[^]]+\\]\\s*$', '')
      order by case when candidate_pce.product_name !~ '\\[' then 0 else 1 end,
        case when coalesce(cie.image_url, '') <> '' then 0 else 1 end, cie.match_confidence desc, cie.updated_at desc
      limit 1
    ) tcg_match on true
    left join lateral (
      select coalesce(tpce.market_price_usd, tpce.mid_price_usd, tpce.low_price_usd, tpce.direct_low_price_usd, tpce.high_price_usd) as tcgplayer_price_usd,
        tpce.sub_type_name as tcgplayer_subtype
      from tcgplayer_price_cache_entries tpce
      where tpce.tcgplayer_product_id = coalesce(nullif(direct_cie.tcgplayer_product_id, ''), nullif(tcg_match.tcgplayer_product_id, ''))
        and coalesce(tpce.market_price_usd, tpce.mid_price_usd, tpce.low_price_usd, tpce.direct_low_price_usd, tpce.high_price_usd) is not null
      order by case when lower(tpce.sub_type_name) in ('', 'normal') then 0 else 1 end,
        tpce.market_price_usd desc nulls last
      limit 1
    ) tcg_price on true
    ${whereSql}
    order by pce.product_name, pce.expansion_name, pce.card_number
    limit ${limitPlaceholder}
  `, params);
  const rows = result.rows
    .map((row) => ({ row, score: scorePriceChartingSearchRow(row, parsedQuery) }))
    .filter((entry) => !parsedQuery.tokens.length || entry.score > 0)
    .sort((left, right) => right.score - left.score || String(left.row.product_name).localeCompare(String(right.row.product_name), "es", { numeric: true }))
    .slice(0, safeLimit)
    .map((entry) => entry.row);
  const classifications = await classifyCatalogReferences(db, rows.map((row) => ({
    name: String(row.product_name), expansion: String(row.expansion_name || ''), number: String(row.card_number || ''),
    languageGroup: inferLanguageGroup(String(row.expansion_name || ''), String(row.product_name || ''), String(row.canonical_url || ''), String(row.language_group || '')),
    priceChartingId: String(row.pricecharting_id || '')
  })));
  return {
    entries: rows.map((row, index) => ({
      cardType: classifications[index].cardType,
      priceChartingId: String(row.pricecharting_id),
      canonicalUrl: String(row.canonical_url || ""),
      sourceUrl: String(row.source_url || ""),
      productName: String(row.product_name),
      normalizedName: String(row.normalized_name),
      expansionName: String(row.expansion_name || ""),
      normalizedExpansion: String(row.normalized_expansion || ""),
      cardNumber: String(row.card_number || ""),
      finish: inferFinishFromPriceChartingName(String(row.product_name || ""), String(row.canonical_url || "")),
      loosePriceUsd: optionalNumber(row.loose_price_usd) ?? null,
      tcgplayerPriceUsd: optionalNumber(row.tcgplayer_price_usd) ?? null,
      tcgplayerSubtype: String(row.tcgplayer_subtype || ""),
      imageUrl: String(row.image_url || ""),
      imageFallbackUrl: String(row.fallback_image_url || ""),
      languageGroup: inferLanguageGroup(String(row.expansion_name || ""), String(row.product_name || ""), String(row.canonical_url || ""), String(row.language_group || "")),
      searchKey: String(row.search_key),
      importedAt: String(row.imported_at)
    })),
    status: await getPriceChartingCacheStatus(db)
  };
}

export async function listUnifiedCatalogCards(db: PGlite, query = "", limit = 50, languageGroup = "all", includeStatus = true): Promise<{
  entries: UnifiedCatalogEntry[];
  status?: PriceChartingCacheStatus;
}> {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const parsedQuery = parseSearchQuery(query);
  const safeLanguageGroup = normalizeLanguageGroupFilter(languageGroup);
  const params: unknown[] = [];
  const clauses: string[] = [];
  if (safeLanguageGroup !== "all") {
    params.push(safeLanguageGroup);
    clauses.push(`pce.language_group = $${params.length}`);
  }
  const fullTextGroups = parsedQuery.textTokens
    .map((token) => searchTokenVariants(token)
      .map((variant) => variant.replace(/[^\p{L}\p{N}]/gu, ""))
      .filter(Boolean))
    .filter((variants) => variants.length);
  if (fullTextGroups.length) {
    params.push(fullTextGroups.map((variants) => variants.length === 1
      ? `${variants[0]}:*`
      : `(${variants.map((variant) => `${variant}:*`).join(" | ")})`).join(" & "));
    clauses.push(`to_tsvector('simple', pce.search_key || ' ' || lower(pce.pricecharting_id)) @@ to_tsquery('simple', $${params.length})`);
  }
  if (parsedQuery.numberTokens.length) {
    const numberClauses = parsedQuery.numberTokens.map((token) => {
      params.push(token);
      const exact = `$${params.length}`;
      return `(regexp_replace(lower(split_part(pce.card_number, '/', 1)), '^0+', '') = ${exact} or pce.pricecharting_id = ${exact})`;
    });
    clauses.push(`(${numberClauses.join(" or ")})`);
  }
  const whereSql = clauses.length ? `where ${clauses.join(" and ")}` : "";
  params.push(safeLimit);
  const limitPlaceholder = `$${params.length}`;
  const result = await db.query<Record<string, unknown>>(`
    with candidates as materialized (
      select pce.*
      from pricecharting_cache_entries pce
      ${whereSql}
      order by pce.product_name, pce.expansion_name, pce.card_number
      limit ${limitPlaceholder}
    )
    select pce.pricecharting_id as catalog_id,
      pce.pricecharting_id,
      coalesce(nullif(direct_cie.tcgplayer_product_id, ''), nullif(tcg_match.tcgplayer_product_id, ''), '') as tcgplayer_product_id,
      pce.canonical_url as pricecharting_url,
      coalesce(nullif(direct_cie.tcgplayer_url, ''), nullif(tcg_match.tcgplayer_url, ''), '') as tcgplayer_url,
      pce.product_name,
      pce.normalized_name,
      pce.expansion_name,
      pce.normalized_expansion,
      pce.card_number,
      pce.language_group,
      pce.loose_price_usd as pricecharting_price_usd,
      tcg_price.tcgplayer_price_usd,
      tcg_price.tcgplayer_subtype,
      coalesce(nullif(pic.public_url, ''), nullif(direct_cie.image_url, ''), nullif(tcg_match.image_url, ''), nullif(pic.source_image_url, ''), nullif(pce.image_url, ''), '') as image_url,
      case when coalesce(nullif(pic.public_url, ''), nullif(direct_cie.image_url, ''), nullif(tcg_match.image_url, ''), nullif(pic.source_image_url, ''), nullif(pce.image_url, ''), '') <> '' then true else false end as has_image,
      case when pce.loose_price_usd is not null then true else false end as has_pricecharting_price,
      case when tcg_price.tcgplayer_price_usd is not null then true else false end as has_tcgplayer_price,
      pce.search_key,
      pce.imported_at,
      greatest(coalesce(pce.imported_at, timestamp with time zone 'epoch'), coalesce(direct_cie.updated_at, timestamp with time zone 'epoch'), coalesce(tcg_match.updated_at, timestamp with time zone 'epoch')) as updated_at
    from candidates pce
    left join pricecharting_image_cache pic using (pricecharting_id)
    left join card_index_entries direct_cie on direct_cie.pricecharting_id = pce.pricecharting_id
    left join lateral (
      select cie.image_url, cie.tcgplayer_product_id, cie.tcgplayer_url, cie.updated_at
      from card_index_entries cie
      join pricecharting_cache_entries candidate_pce on candidate_pce.pricecharting_id = cie.pricecharting_id
      where cie.pricecharting_id <> pce.pricecharting_id
        and (coalesce(cie.image_url, '') <> '' or coalesce(cie.tcgplayer_product_id, '') <> '')
        and candidate_pce.language_group = pce.language_group
        and candidate_pce.normalized_expansion = pce.normalized_expansion
        and (
          case
            when lower(regexp_replace(split_part(coalesce(candidate_pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')) ~ '^[0-9]+$'
              then coalesce(nullif(ltrim(lower(regexp_replace(split_part(coalesce(candidate_pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')), '0'), ''), '0')
            else lower(regexp_replace(split_part(coalesce(candidate_pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g'))
          end
        ) = (
          case
            when lower(regexp_replace(split_part(coalesce(pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')) ~ '^[0-9]+$'
              then coalesce(nullif(ltrim(lower(regexp_replace(split_part(coalesce(pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')), '0'), ''), '0')
            else lower(regexp_replace(split_part(coalesce(pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g'))
          end
        )
        and regexp_replace(lower(candidate_pce.product_name), '\\s*\\[[^]]+\\]\\s*$', '') =
            regexp_replace(lower(pce.product_name), '\\s*\\[[^]]+\\]\\s*$', '')
      order by case when candidate_pce.product_name !~ '\\[' then 0 else 1 end,
        case when coalesce(cie.image_url, '') <> '' then 0 else 1 end, cie.match_confidence desc, cie.updated_at desc
      limit 1
    ) tcg_match on true
    left join lateral (
      select coalesce(tpce.market_price_usd, tpce.mid_price_usd, tpce.low_price_usd, tpce.direct_low_price_usd, tpce.high_price_usd) as tcgplayer_price_usd,
        tpce.sub_type_name as tcgplayer_subtype
      from tcgplayer_price_cache_entries tpce
      where tpce.tcgplayer_product_id = coalesce(nullif(direct_cie.tcgplayer_product_id, ''), nullif(tcg_match.tcgplayer_product_id, ''))
        and coalesce(tpce.market_price_usd, tpce.mid_price_usd, tpce.low_price_usd, tpce.direct_low_price_usd, tpce.high_price_usd) is not null
      order by case when lower(tpce.sub_type_name) in ('', 'normal') then 0 else 1 end,
        tpce.market_price_usd desc nulls last
      limit 1
    ) tcg_price on true
    order by pce.product_name, pce.expansion_name, pce.card_number
  `, params);
  const rows = result.rows
    .map((row) => ({
      row,
      score: scorePriceChartingSearchRow({
        product_name: row.product_name,
        expansion_name: row.expansion_name,
        card_number: row.card_number,
        search_key: row.search_key,
        pricecharting_id: row.pricecharting_id
      }, parsedQuery)
    }))
    .filter((entry) => !parsedQuery.tokens.length || entry.score > 0)
    .sort((left, right) => {
      const leftPriced = Boolean(left.row.pricecharting_price_usd);
      const rightPriced = Boolean(right.row.pricecharting_price_usd);
      if (leftPriced !== rightPriced) return leftPriced ? -1 : 1;
      return right.score - left.score || String(left.row.product_name).localeCompare(String(right.row.product_name), "es", { numeric: true });
    })
    .slice(0, safeLimit)
    .map((entry) => entry.row);
  const entries = rows.map(mapUnifiedCatalogRow);
  const classifications = await classifyCatalogReferences(db, entries.map((entry) => ({
    name: entry.productName, expansion: entry.expansionName, number: entry.cardNumber,
    languageGroup: entry.languageGroup, priceChartingId: entry.priceChartingId, tcgplayerProductId: entry.tcgplayerProductId
  })));
  entries.forEach((entry, index) => { entry.cardType = classifications[index].cardType; });
  return {
    entries,
    ...(includeStatus ? { status: await getPriceChartingCacheStatus(db) } : {})
  };
}

export async function ensurePriceChartingImageQueueForAll(db: PGlite, limit = 1000): Promise<{ queued: number }> {
  const safeLimit = Math.max(1, Math.min(5000, Math.floor(limit)));
  const result = await db.query<{ queued: number }>(`
    with candidates as (
      select pce.pricecharting_id, pce.canonical_url
      from pricecharting_cache_entries pce
      left join pricecharting_image_cache pic using (pricecharting_id)
      where pic.pricecharting_id is null or pic.status = 'failed'
      order by pce.imported_at desc, pce.pricecharting_id
      limit $1
    ),
    upserted as (
      insert into pricecharting_image_cache (
        pricecharting_id, status, priority, source_page_url, next_attempt_at, created_at, updated_at
      )
      select pricecharting_id, 'pending', 100, canonical_url, now(), now(), now()
      from candidates
      on conflict (pricecharting_id) do update set
        status = case when pricecharting_image_cache.status = 'downloaded' then pricecharting_image_cache.status else 'pending' end,
        priority = least(pricecharting_image_cache.priority, excluded.priority),
        source_page_url = coalesce(nullif(pricecharting_image_cache.source_page_url, ''), excluded.source_page_url),
        error_message = case when pricecharting_image_cache.status = 'downloaded' then pricecharting_image_cache.error_message else '' end,
        next_attempt_at = case when pricecharting_image_cache.status = 'downloaded' then pricecharting_image_cache.next_attempt_at else now() end,
        updated_at = now()
      returning pricecharting_id
    )
    select count(*)::integer as queued from upserted
  `, [safeLimit]);
  return { queued: Number(result.rows[0]?.queued || 0) };
}

export async function ensurePriceChartingImageQueueForStock(db: PGlite, businessId: string): Promise<{ queued: number }> {
  const result = await db.query<{ queued: number }>(`
    with stock_products as (
      select distinct
        p.id as product_id,
        p.name,
        p.expansion,
        coalesce(p.card_number, '') as card_number
      from inventory_items ii
      join card_products p on p.id = ii.product_id
      where ii.business_id = $1
        and ii.active = true
        and (
          coalesce(p.image_url, '') = ''
          or p.image_url like '/pricecharting-images/%'
        )
    ),
    stock_matches as (
      select distinct
        coalesce(direct_match.pricecharting_id, catalog_match.pricecharting_id) as pricecharting_id,
        coalesce(direct_match.canonical_url, catalog_match.canonical_url) as canonical_url
      from stock_products stock
      left join lateral (
        select pce.pricecharting_id, pce.canonical_url
        from external_identifiers ei
        join external_sources es on es.id = ei.source_id and es.name = 'pricecharting'
        join pricecharting_cache_entries pce on pce.pricecharting_id = ei.external_id
        where ei.business_id = $1
          and ei.product_id = stock.product_id
        order by ei.id
        limit 1
      ) direct_match on true
      left join lateral (
        select pce.pricecharting_id, pce.canonical_url
        from pricecharting_cache_entries pce
        where direct_match.pricecharting_id is null
          and pce.normalized_name = trim(regexp_replace(regexp_replace(lower(stock.name), '[^a-z0-9]+', ' ', 'g'), '\\s+', ' ', 'g'))
          and pce.normalized_expansion = trim(regexp_replace(regexp_replace(lower(stock.expansion), '[^a-z0-9]+', ' ', 'g'), '\\s+', ' ', 'g'))
          and regexp_replace(lower(regexp_replace(split_part(coalesce(pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')), '^0+', '') =
              regexp_replace(lower(regexp_replace(split_part(stock.card_number, '/', 1), '[^a-zA-Z0-9]+', '', 'g')), '^0+', '')
        order by pce.imported_at desc
        limit 1
      ) catalog_match on true
      where coalesce(direct_match.pricecharting_id, catalog_match.pricecharting_id, '') <> ''
    ),
    upserted as (
      insert into pricecharting_image_cache (
        pricecharting_id, status, priority, source_page_url, next_attempt_at, created_at, updated_at
      )
      select pricecharting_id, 'pending', 10, canonical_url, now(), now(), now()
      from stock_matches
      on conflict (pricecharting_id) do update set
        status = case when pricecharting_image_cache.status = 'downloaded' then pricecharting_image_cache.status else 'pending' end,
        priority = least(pricecharting_image_cache.priority, excluded.priority),
        source_page_url = coalesce(nullif(pricecharting_image_cache.source_page_url, ''), excluded.source_page_url),
        error_message = case when pricecharting_image_cache.status = 'downloaded' then pricecharting_image_cache.error_message else '' end,
        next_attempt_at = case when pricecharting_image_cache.status = 'downloaded' then pricecharting_image_cache.next_attempt_at else now() end,
        updated_at = now()
      where pricecharting_image_cache.status <> 'downloaded'
        and coalesce(pricecharting_image_cache.source_image_url, '') = ''
        and coalesce(pricecharting_image_cache.public_url, '') = ''
      returning pricecharting_id
    )
    select count(*)::integer as queued from upserted
  `, [businessId]);
  return { queued: Number(result.rows[0]?.queued || 0) };
}

export async function repairStockImagesFromCatalog(db: PGlite, businessId: string): Promise<{ productsUpdated: number; stockItemsUpdated: number }> {
  const result = await db.query<{ products_updated: number; stock_items_updated: number }>(`
    with targets as (
      select distinct
        p.id as product_id,
        coalesce(nullif(ei.external_id, ''), '') as pricecharting_id
      from inventory_items ii
      join card_products p on p.id = ii.product_id
      left join external_sources es on es.name = 'pricecharting'
      left join external_identifiers ei on
        ei.product_id = p.id
        and ei.business_id = ii.business_id
        and ei.source_id = es.id
      where ii.business_id = $1
        and ii.active = true
        and (
          coalesce(p.image_url, '') = ''
          or p.image_url like '/pricecharting-images/%'
        )
    ),
    replacements as (
      select distinct on (targets.product_id)
        targets.product_id,
        ucc.image_url
      from targets
      join unified_catalog_cards ucc on ucc.pricecharting_id = targets.pricecharting_id
      where targets.pricecharting_id <> ''
        and (ucc.image_url like 'http://%' or ucc.image_url like 'https://%')
      order by
        targets.product_id,
        case when ucc.image_url like '%/storage/v1/object/public/%' then 0 else 1 end,
        ucc.updated_at desc
    ),
    updated as (
      update card_products p
      set image_url = replacements.image_url,
        updated_at = now()
      from replacements
      where p.id = replacements.product_id
        and (
          coalesce(p.image_url, '') = ''
          or p.image_url like '/pricecharting-images/%'
        )
      returning p.id
    )
    select
      (select count(*)::integer from updated) as products_updated,
      (
        select count(*)::integer
        from inventory_items ii
        where ii.business_id = $1
          and ii.active = true
          and ii.product_id in (select id from updated)
      ) as stock_items_updated
  `, [businessId]);
  return {
    productsUpdated: Number(result.rows[0]?.products_updated || 0),
    stockItemsUpdated: Number(result.rows[0]?.stock_items_updated || 0)
  };
}

export async function ensurePriceChartingImageQueueForActiveClaim(db: PGlite, businessId: string): Promise<{ queued: number; missing: number }> {
  const result = await db.query<{ queued: number; missing: number }>(`
    with active_claim as (
      select id
      from claim_sessions
      where business_id = $1 and status = 'open'
      order by created_at desc
      limit 1
    ),
    claim_matches as (
      select distinct cc.pricecharting_id, coalesce(nullif(cc.canonical_url, ''), pce.canonical_url) as canonical_url
      from claim_cards cc
      join active_claim ac on ac.id = cc.claim_id
      join pricecharting_cache_entries pce on pce.pricecharting_id = cc.pricecharting_id
      left join pricecharting_image_cache pic on pic.pricecharting_id = cc.pricecharting_id
      where cc.business_id = $1
        and cc.status <> 'ignored'
        and coalesce(cc.pricecharting_id, '') <> ''
        and (
          pic.pricecharting_id is null
          or pic.status = 'failed'
          or coalesce(
            nullif(case when pic.public_url like 'http://%' or pic.public_url like 'https://%' then pic.public_url else '' end, ''),
            nullif(case when pic.source_image_url like 'http://%' or pic.source_image_url like 'https://%' then pic.source_image_url else '' end, ''),
            nullif(case when cc.image_url like 'http://%' or cc.image_url like 'https://%' then cc.image_url else '' end, ''),
            ''
          ) = ''
        )
    ),
    upserted as (
      insert into pricecharting_image_cache (
        pricecharting_id, status, priority, source_page_url, next_attempt_at, created_at, updated_at
      )
      select pricecharting_id, 'pending', 1, canonical_url, now(), now(), now()
      from claim_matches
      on conflict (pricecharting_id) do update set
        status = case when pricecharting_image_cache.status = 'downloaded' then pricecharting_image_cache.status else 'pending' end,
        priority = least(pricecharting_image_cache.priority, excluded.priority),
        source_page_url = coalesce(nullif(pricecharting_image_cache.source_page_url, ''), excluded.source_page_url),
        error_message = case when pricecharting_image_cache.status = 'downloaded' then pricecharting_image_cache.error_message else '' end,
        next_attempt_at = case when pricecharting_image_cache.status = 'downloaded' then pricecharting_image_cache.next_attempt_at else now() end,
        updated_at = now()
      returning pricecharting_id
    )
    select
      (select count(*)::integer from upserted) as queued,
      (select count(*)::integer from claim_matches) as missing
  `, [businessId]);
  return {
    queued: Number(result.rows[0]?.queued || 0),
    missing: Number(result.rows[0]?.missing || 0)
  };
}

export async function getPriceChartingImageCacheStatus(db: PGlite, businessId = demoBusinessId): Promise<PriceChartingImageCacheStatus> {
  const counts = await db.query<Record<string, unknown>>(`
    select
      count(pic.pricecharting_id)::integer as total_entries,
      count(*) filter (where pic.status = 'pending')::integer as pending_entries,
      count(*) filter (where coalesce(pic.source_image_url, '') <> '')::integer as url_entries,
      count(*) filter (where pic.status = 'downloaded')::integer as downloaded_entries,
      count(*) filter (where pic.status = 'failed')::integer as failed_entries,
      coalesce(sum(pic.byte_size), 0)::bigint as bytes_stored
    from pricecharting_image_cache pic
  `);
  const stockLinked = await db.query<{ stock_linked_entries: number }>(`
    with stock_products as (
      select distinct
        p.id as product_id,
        p.name,
        p.expansion,
        coalesce(p.card_number, '') as card_number
      from inventory_items ii
      join card_products p on p.id = ii.product_id
      where ii.business_id = $1 and ii.active = true
    ),
    direct_matches as (
      select distinct ei.external_id as pricecharting_id
      from stock_products sp
      join external_identifiers ei on ei.product_id = sp.product_id
      where ei.business_id = $1 and coalesce(ei.external_id, '') <> ''
    ),
    catalog_matches as (
      select distinct pce.pricecharting_id
      from stock_products sp
      join pricecharting_cache_entries pce on
        pce.normalized_expansion = lower(sp.expansion)
        and coalesce(nullif(pce.card_number, ''), '') = sp.card_number
        and pce.normalized_name = lower(sp.name)
    ),
    stock_matches as (
      select pricecharting_id from direct_matches
      union
      select pricecharting_id from catalog_matches
    )
    select count(distinct pic.pricecharting_id)::integer as stock_linked_entries
    from pricecharting_image_cache pic
    join stock_matches sm on sm.pricecharting_id = pic.pricecharting_id
  `, [businessId]);
  const row = counts.rows[0] || {};
  return {
    totalEntries: Number(row.total_entries || 0),
    pendingEntries: Number(row.pending_entries || 0),
    urlEntries: Number(row.url_entries || 0),
    downloadedEntries: Number(row.downloaded_entries || 0),
    failedEntries: Number(row.failed_entries || 0),
    bytesStored: Number(row.bytes_stored || 0),
    stockLinkedEntries: Number(stockLinked.rows[0]?.stock_linked_entries || 0)
  };
}

export async function getImageDatabaseQuality(db: PGlite, businessId = demoBusinessId): Promise<ImageDatabaseQuality> {
  const summaryResult = await db.query<Record<string, unknown>>(`
    with active_stock as (
      select
        ii.id,
        ii.sku,
        ii.quantity_on_hand,
        p.id as product_id,
        p.name,
        p.expansion,
        coalesce(p.card_number, '') as card_number,
        coalesce(p.image_url, '') as product_image_url,
        nullif(ei.external_id, '') as direct_pricecharting_id
      from inventory_items ii
      join card_products p on p.id = ii.product_id
      left join external_sources es on es.name = 'pricecharting'
      left join external_identifiers ei on ei.product_id = p.id and ei.business_id = ii.business_id and ei.source_id = es.id
      where ii.business_id = $1
        and ii.active = true
    ),
    stock_with_match as (
      select
        active_stock.*,
        coalesce(active_stock.direct_pricecharting_id, pce.pricecharting_id) as pricecharting_id
      from active_stock
      left join pricecharting_cache_entries pce on active_stock.direct_pricecharting_id is null
        and pce.normalized_name = lower(active_stock.name)
        and pce.normalized_expansion = lower(active_stock.expansion)
        and coalesce(pce.card_number, '') = active_stock.card_number
    ),
    open_claim_missing as (
      select coalesce(sum(greatest(1, cc.quantity)), 0)::integer as missing
      from claim_sessions cs
      join claim_cards cc on cc.claim_id = cs.id
      where cs.business_id = $1
        and cs.status = 'open'
        and cc.business_id = $1
        and cc.status <> 'ignored'
        and coalesce(case when cc.image_url like 'http://%' or cc.image_url like 'https://%' then cc.image_url else '' end, '') = ''
    )
    select
      (select count(*) from active_stock)::integer as stock_items,
      (select count(*) from active_stock where product_image_url = '')::integer as stock_items_missing_image,
      (select count(*) from stock_with_match where product_image_url = '' and coalesce(pricecharting_id, '') <> '')::integer as stock_items_missing_image_with_pricecharting,
      (select count(distinct product_id) from active_stock where product_image_url like '/pricecharting-images/%')::integer as products_using_local_image_urls,
      (select missing from open_claim_missing)::integer as open_claim_cards_missing_image,
      (select count(*) from pricecharting_cache_entries)::integer as catalog_entries,
      (
        select count(*)
        from pricecharting_cache_entries pce
        left join pricecharting_image_cache pic using (pricecharting_id)
        where coalesce(
          nullif(case when pic.public_url like 'http://%' or pic.public_url like 'https://%' then pic.public_url else '' end, ''),
          nullif(case when pic.source_image_url like 'http://%' or pic.source_image_url like 'https://%' then pic.source_image_url else '' end, ''),
          nullif(case when pce.image_url like 'http://%' or pce.image_url like 'https://%' then pce.image_url else '' end, ''),
          ''
        ) <> ''
      )::integer as catalog_entries_with_any_image,
      (select count(*) from pricecharting_image_cache where status = 'downloaded')::integer as catalog_entries_downloaded,
      (select count(*) from pricecharting_image_cache where status = 'failed')::integer as image_cache_failed,
      (select count(*) from pricecharting_image_cache where status = 'pending')::integer as image_cache_pending,
      (select count(*) from pricecharting_image_cache where status = 'url_found')::integer as image_cache_url_found
  `, [businessId]);
  const summaryRow = summaryResult.rows[0] || {};
  const summary = {
    stockItems: Number(summaryRow.stock_items || 0),
    stockItemsMissingImage: Number(summaryRow.stock_items_missing_image || 0),
    stockItemsMissingImageWithPriceCharting: Number(summaryRow.stock_items_missing_image_with_pricecharting || 0),
    productsUsingLocalImageUrls: Number(summaryRow.products_using_local_image_urls || 0),
    openClaimCardsMissingImage: Number(summaryRow.open_claim_cards_missing_image || 0),
    catalogEntries: Number(summaryRow.catalog_entries || 0),
    catalogEntriesWithAnyImage: Number(summaryRow.catalog_entries_with_any_image || 0),
    catalogEntriesDownloaded: Number(summaryRow.catalog_entries_downloaded || 0),
    imageCacheFailed: Number(summaryRow.image_cache_failed || 0),
    imageCachePending: Number(summaryRow.image_cache_pending || 0),
    imageCacheUrlFound: Number(summaryRow.image_cache_url_found || 0)
  };
  const stockMissing = await db.query<Record<string, unknown>>(`
    with active_stock as (
      select
        ii.id,
        ii.sku,
        ii.quantity_on_hand,
        p.id as product_id,
        p.name,
        p.expansion,
        coalesce(p.card_number, '') as card_number,
        nullif(ei.external_id, '') as direct_pricecharting_id
      from inventory_items ii
      join card_products p on p.id = ii.product_id
      left join external_sources es on es.name = 'pricecharting'
      left join external_identifiers ei on ei.product_id = p.id and ei.business_id = ii.business_id and ei.source_id = es.id
      where ii.business_id = $1
        and ii.active = true
        and coalesce(p.image_url, '') = ''
    ),
    matched as (
      select
        active_stock.*,
        coalesce(active_stock.direct_pricecharting_id, pce.pricecharting_id) as pricecharting_id
      from active_stock
      left join pricecharting_cache_entries pce on active_stock.direct_pricecharting_id is null
        and pce.normalized_name = lower(active_stock.name)
        and pce.normalized_expansion = lower(active_stock.expansion)
        and coalesce(pce.card_number, '') = active_stock.card_number
    )
    select distinct on (matched.id)
      matched.id,
      matched.sku,
      matched.name,
      matched.expansion,
      matched.card_number,
      matched.quantity_on_hand,
      matched.pricecharting_id,
      coalesce(pic.status, 'sin cache') as cache_status,
      coalesce(
        nullif(case when pic.public_url like 'http://%' or pic.public_url like 'https://%' then pic.public_url else '' end, ''),
        nullif(case when pic.source_image_url like 'http://%' or pic.source_image_url like 'https://%' then pic.source_image_url else '' end, ''),
        nullif(case when pce.image_url like 'http://%' or pce.image_url like 'https://%' then pce.image_url else '' end, ''),
        ''
      ) as candidate_image_url
    from matched
    left join pricecharting_cache_entries pce on pce.pricecharting_id = matched.pricecharting_id
    left join pricecharting_image_cache pic on pic.pricecharting_id = matched.pricecharting_id
    where coalesce(matched.pricecharting_id, '') <> ''
    order by matched.id, case when coalesce(
      nullif(case when pic.public_url like 'http://%' or pic.public_url like 'https://%' then pic.public_url else '' end, ''),
      nullif(case when pic.source_image_url like 'http://%' or pic.source_image_url like 'https://%' then pic.source_image_url else '' end, ''),
      nullif(case when pce.image_url like 'http://%' or pce.image_url like 'https://%' then pce.image_url else '' end, ''),
      ''
    ) <> '' then 0 else 1 end, matched.quantity_on_hand desc
    limit 20
  `, [businessId]);
  const failedImages = await db.query<Record<string, unknown>>(`
    select
      pic.pricecharting_id,
      pce.product_name,
      pce.expansion_name,
      pce.card_number,
      pce.canonical_url,
      coalesce(
        nullif(case when pic.public_url like 'http://%' or pic.public_url like 'https://%' then pic.public_url else '' end, ''),
        nullif(case when pic.source_image_url like 'http://%' or pic.source_image_url like 'https://%' then pic.source_image_url else '' end, ''),
        nullif(case when pce.image_url like 'http://%' or pce.image_url like 'https://%' then pce.image_url else '' end, ''),
        ''
      ) as candidate_image_url,
      pic.attempts,
      pic.error_message
    from pricecharting_image_cache pic
    left join pricecharting_cache_entries pce using (pricecharting_id)
    where pic.status = 'failed'
    order by pic.attempts desc, pic.updated_at desc
    limit 12
  `);
  const localRisks = await db.query<Record<string, unknown>>(`
    select
      p.id,
      p.name,
      p.expansion,
      coalesce(p.card_number, '') as card_number,
      p.image_url,
      count(ii.id)::integer as stock_items
    from card_products p
    join inventory_items ii on ii.product_id = p.id and ii.business_id = $1 and ii.active = true
    where coalesce(p.image_url, '') like '/pricecharting-images/%'
    group by p.id, p.name, p.expansion, p.card_number, p.image_url
    order by count(ii.id) desc, p.name
    limit 12
  `, [businessId]);
  const imageCoverage = summary.catalogEntries ? summary.catalogEntriesWithAnyImage / summary.catalogEntries : 1;
  const priorities: ImageDatabaseQuality["priorities"] = [
    {
      key: "stock_missing_image",
      label: "Stock sin imagen",
      count: summary.stockItemsMissingImage,
      severity: summary.stockItemsMissingImage > 0 ? "danger" : "ok",
      action: "Completar imagenes del stock"
    },
    {
      key: "stock_missing_image_with_pc",
      label: "Stock con PC listo para resolver",
      count: summary.stockItemsMissingImageWithPriceCharting,
      severity: summary.stockItemsMissingImageWithPriceCharting > 0 ? "warn" : "ok",
      action: "Procesar cola prioritaria de stock"
    },
    {
      key: "local_image_urls",
      label: "URLs locales en productos",
      count: summary.productsUsingLocalImageUrls,
      severity: summary.productsUsingLocalImageUrls > 0 ? "warn" : "ok",
      action: "Migrar a URLs publicas de Supabase"
    },
    {
      key: "open_claim_missing",
      label: "Claim activo sin imagen",
      count: summary.openClaimCardsMissingImage,
      severity: summary.openClaimCardsMissingImage > 0 ? "danger" : "ok",
      action: "Buscar imagenes antes de generar grilla"
    },
    {
      key: "failed_image_cache",
      label: "Imagenes fallidas",
      count: summary.imageCacheFailed,
      severity: summary.imageCacheFailed > 0 ? "warn" : "ok",
      action: "Reintentar con fuente externa o revisar errores"
    },
    {
      key: "catalog_coverage",
      label: "Cobertura catalogo",
      count: Math.round(imageCoverage * 100),
      severity: imageCoverage >= 0.75 ? "ok" : imageCoverage >= 0.45 ? "warn" : "danger",
      action: "Procesar imagenes automaticamente"
    }
  ];
  return {
    generatedAt: new Date().toISOString(),
    summary,
    priorities,
    stockMissingImage: stockMissing.rows.map((row) => ({
      inventoryItemId: String(row.id),
      sku: String(row.sku || ""),
      name: String(row.name || ""),
      expansion: String(row.expansion || ""),
      number: String(row.card_number || ""),
      quantityOnHand: Number(row.quantity_on_hand || 0),
      priceChartingId: String(row.pricecharting_id || ""),
      cacheStatus: String(row.cache_status || ""),
      candidateImageUrl: String(row.candidate_image_url || "")
    })),
    failedImages: failedImages.rows.map((row) => ({
      priceChartingId: String(row.pricecharting_id || ""),
      name: String(row.product_name || ""),
      expansion: String(row.expansion_name || ""),
      number: String(row.card_number || ""),
      candidateImageUrl: String(row.candidate_image_url || ""),
      attempts: Number(row.attempts || 0),
      errorMessage: String(row.error_message || ""),
      canonicalUrl: String(row.canonical_url || "")
    })),
    localImageRisks: localRisks.rows.map((row) => ({
      productId: String(row.id || ""),
      name: String(row.name || ""),
      expansion: String(row.expansion || ""),
      number: String(row.card_number || ""),
      imageUrl: String(row.image_url || ""),
      stockItems: Number(row.stock_items || 0)
    }))
  };
}

export async function claimPriceChartingImageQueue(db: PGlite, limit = 5, options: {
  includeUrlFound?: boolean;
  onlyMissingSourceImageUrl?: boolean;
  onlyWithSourceImageUrl?: boolean;
  activeClaimBusinessId?: string;
} = {}): Promise<PriceChartingImageQueueEntry[]> {
  const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit)));
  const statusSql = options.includeUrlFound ? "pic.status in ('pending', 'url_found')" : "pic.status = 'pending'";
  const sourceSql = options.onlyMissingSourceImageUrl
    ? "and coalesce(pic.source_image_url, '') = ''"
    : options.onlyWithSourceImageUrl
      ? "and coalesce(pic.source_image_url, '') <> ''"
      : "";
  const params: unknown[] = [safeLimit];
  const activeClaimSql = options.activeClaimBusinessId
    ? `and exists (
        select 1
        from claim_sessions cs
        join claim_cards cc on cc.claim_id = cs.id
        where cs.business_id = $2
          and cs.status = 'open'
          and cc.business_id = $2
          and cc.status <> 'ignored'
          and cc.pricecharting_id = pce.pricecharting_id
          and coalesce(cc.pricecharting_id, '') <> ''
          and coalesce(
            nullif(case when pic.public_url like 'http://%' or pic.public_url like 'https://%' then pic.public_url else '' end, ''),
            nullif(case when pic.source_image_url like 'http://%' or pic.source_image_url like 'https://%' then pic.source_image_url else '' end, ''),
            nullif(case when cc.image_url like 'http://%' or cc.image_url like 'https://%' then cc.image_url else '' end, ''),
            ''
          ) = ''
      )`
    : "";
  if (options.activeClaimBusinessId) params.push(options.activeClaimBusinessId);
  const result = await db.query<Record<string, unknown>>(`
    select
      pce.pricecharting_id,
      pce.product_name,
      pce.expansion_name,
      pce.card_number,
      coalesce(nullif(pic.source_page_url, ''), pce.canonical_url) as canonical_url,
      pic.source_image_url,
      pic.attempts,
      pic.priority
    from pricecharting_image_cache pic
    join pricecharting_cache_entries pce using (pricecharting_id)
    where ${statusSql}
      and pic.next_attempt_at <= now()
      ${sourceSql}
      ${activeClaimSql}
    order by pic.priority, pic.updated_at, pce.product_name
    limit $1
  `, params);
  return result.rows.map((row) => ({
    priceChartingId: String(row.pricecharting_id),
    productName: String(row.product_name),
    expansionName: String(row.expansion_name || ""),
    cardNumber: String(row.card_number || ""),
    canonicalUrl: String(row.canonical_url || ""),
    sourceImageUrl: String(row.source_image_url || ""),
    attempts: Number(row.attempts || 0),
    priority: Number(row.priority || 100)
  }));
}

export async function listActiveClaimMissingPriceChartingImages(db: PGlite, businessId: string, limit = 250): Promise<PriceChartingImageQueueEntry[]> {
  const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
  const result = await db.query<Record<string, unknown>>(`
    with active_claim as (
      select id
      from claim_sessions
      where business_id = $1 and status = 'open'
      order by created_at desc
      limit 1
    )
    select distinct on (cc.pricecharting_id)
      cc.pricecharting_id,
      coalesce(nullif(cc.product_name, ''), pce.product_name) as product_name,
      coalesce(nullif(cc.expansion_name, ''), pce.expansion_name) as expansion_name,
      coalesce(nullif(cc.card_number, ''), pce.card_number) as card_number,
      coalesce(nullif(cc.canonical_url, ''), pce.canonical_url) as canonical_url,
      coalesce(pic.source_image_url, '') as source_image_url,
      coalesce(pic.attempts, 0)::integer as attempts,
      coalesce(pic.priority, 1)::integer as priority,
      coalesce(cs.sort_order, 999999)::integer as section_sort_order,
      cc.sort_order
    from claim_cards cc
    join active_claim ac on ac.id = cc.claim_id
    join pricecharting_cache_entries pce on pce.pricecharting_id = cc.pricecharting_id
    left join claim_sections cs on cs.id = cc.section_id
    left join pricecharting_image_cache pic on pic.pricecharting_id = cc.pricecharting_id
    where cc.business_id = $1
      and cc.status <> 'ignored'
      and coalesce(cc.pricecharting_id, '') <> ''
      and coalesce(
        nullif(case when pic.public_url like 'http://%' or pic.public_url like 'https://%' then pic.public_url else '' end, ''),
        nullif(case when pic.source_image_url like 'http://%' or pic.source_image_url like 'https://%' then pic.source_image_url else '' end, ''),
        nullif(case when cc.image_url like 'http://%' or cc.image_url like 'https://%' then cc.image_url else '' end, ''),
        ''
      ) = ''
    order by cc.pricecharting_id, section_sort_order, cc.sort_order, cc.created_at
    limit $2
  `, [businessId, safeLimit]);
  return result.rows.map((row) => ({
    priceChartingId: String(row.pricecharting_id),
    productName: String(row.product_name || ""),
    expansionName: String(row.expansion_name || ""),
    cardNumber: String(row.card_number || ""),
    canonicalUrl: String(row.canonical_url || ""),
    sourceImageUrl: String(row.source_image_url || ""),
    attempts: Number(row.attempts || 0),
    priority: Number(row.priority || 1)
  }));
}

export async function recordPriceChartingImageUrlDiscovered(db: PGlite, input: {
  priceChartingId: string;
  sourceImageUrl: string;
  publicUrl?: string;
}): Promise<void> {
  const publicUrl = firstWebImageUrl(input.publicUrl, input.sourceImageUrl);
  await db.query(`
    update pricecharting_image_cache
    set status = case when status = 'downloaded' then status else 'url_found' end,
      source_image_url = $2,
      public_url = case when status = 'downloaded' then public_url else $3 end,
      attempts = attempts + 1,
      error_message = '',
      last_attempt_at = now(),
      next_attempt_at = now(),
      updated_at = now()
    where pricecharting_id = $1
  `, [input.priceChartingId, input.sourceImageUrl, publicUrl]);

  await db.query(`
    update pricecharting_cache_entries
    set image_url = $2
    where pricecharting_id = $1
      and coalesce(image_url, '') = ''
      and $2 <> ''
  `, [input.priceChartingId, publicUrl]);

  await db.query(`
    update card_products p
    set image_url = $2,
      updated_at = now()
    from pricecharting_cache_entries pce
    where pce.pricecharting_id = $1
      and $2 <> ''
      and coalesce(p.image_url, '') = ''
      and (
        exists (
          select 1
          from external_identifiers ei
          where ei.product_id = p.id
            and (pce.pricecharting_id = ei.external_id or pce.canonical_url = ei.external_url)
        )
        or (
          pce.normalized_name = lower(p.name)
          and pce.normalized_expansion = lower(p.expansion)
          and coalesce(nullif(pce.card_number, ''), '') = coalesce(p.card_number, '')
        )
      )
  `, [input.priceChartingId, publicUrl]);

  await db.query(`
    update claim_cards
    set image_url = $2,
      updated_at = now()
    where pricecharting_id = $1
      and $2 <> ''
      and status <> 'ignored'
      and (
        coalesce(image_url, '') = ''
        or image_url like '/pricecharting-images/%'
      )
  `, [input.priceChartingId, publicUrl]);
}

export async function deferPriceChartingImageQueueEntry(db: PGlite, input: {
  priceChartingId: string;
  errorMessage: string;
  retryAfterMinutes?: number;
}): Promise<void> {
  const retryAfterMinutes = Math.max(1, Math.min(24 * 60, Math.floor(input.retryAfterMinutes || 10)));
  await db.query(`
    update pricecharting_image_cache
    set status = case when status = 'downloaded' then status else 'pending' end,
      error_message = $2,
      last_attempt_at = now(),
      next_attempt_at = now() + ($3::text || ' minutes')::interval,
      updated_at = now()
    where pricecharting_id = $1
      and coalesce(source_image_url, '') = ''
  `, [input.priceChartingId, input.errorMessage.slice(0, 1000), retryAfterMinutes]);
}

export async function recordPriceChartingImageSuccess(db: PGlite, input: PriceChartingImageDownloadSuccess): Promise<void> {
  const publicUrl = firstWebImageUrl(input.publicUrl, input.sourceImageUrl);
  await db.query(`
    insert into pricecharting_image_cache (
      pricecharting_id, status, source_image_url, local_path, public_url,
      content_type, byte_size, content_hash, attempts, error_message,
      last_attempt_at, next_attempt_at, downloaded_at, created_at, updated_at
    )
    values ($1, 'downloaded', $2, $3, $4, $5, $6, $7, 1, '', now(), now(), now(), now(), now())
    on conflict (pricecharting_id) do update set
      status = 'downloaded',
      source_image_url = excluded.source_image_url,
      local_path = excluded.local_path,
      public_url = excluded.public_url,
      content_type = excluded.content_type,
      byte_size = excluded.byte_size,
      content_hash = excluded.content_hash,
      attempts = pricecharting_image_cache.attempts + 1,
      error_message = '',
      last_attempt_at = now(),
      next_attempt_at = now(),
      downloaded_at = now(),
      updated_at = now()
  `, [input.priceChartingId, input.sourceImageUrl, input.localPath, publicUrl, input.contentType, input.byteSize, input.contentHash]);

  await db.query(`
    update pricecharting_cache_entries
    set image_url = $2
    where pricecharting_id = $1
      and $2 <> ''
  `, [input.priceChartingId, publicUrl]);

  await db.query(`
    update card_products p
    set image_url = $2,
      updated_at = now()
    from pricecharting_cache_entries pce
    where pce.pricecharting_id = $1
      and $2 <> ''
      and coalesce(p.image_url, '') = ''
      and (
        exists (
          select 1
          from external_identifiers ei
          where ei.product_id = p.id
            and (pce.pricecharting_id = ei.external_id or pce.canonical_url = ei.external_url)
        )
        or (
          pce.normalized_name = lower(p.name)
          and pce.normalized_expansion = lower(p.expansion)
          and coalesce(nullif(pce.card_number, ''), '') = coalesce(p.card_number, '')
        )
      )
  `, [input.priceChartingId, publicUrl]);

  await db.query(`
    update claim_cards
    set image_url = $2,
      updated_at = now()
    where pricecharting_id = $1
      and $2 <> ''
      and status <> 'ignored'
      and (
        coalesce(image_url, '') = ''
        or image_url like '/pricecharting-images/%'
      )
  `, [input.priceChartingId, publicUrl]);
}

function firstWebImageUrl(...values: Array<string | undefined | null>): string {
  for (const value of values) {
    const clean = String(value || "").trim();
    if (clean.startsWith("http://") || clean.startsWith("https://")) return clean;
  }
  return "";
}

export async function recordPriceChartingImageFailure(db: PGlite, input: {
  priceChartingId: string;
  errorMessage: string;
  retryAfterMinutes?: number;
}): Promise<void> {
  const retryAfterMinutes = Math.max(15, Math.min(24 * 60, Math.floor(input.retryAfterMinutes || 60)));
  await db.query(`
    insert into pricecharting_image_cache (
      pricecharting_id, status, attempts, error_message,
      last_attempt_at, next_attempt_at, created_at, updated_at
    )
    values ($1, 'pending', 1, $2, now(), now() + ($3::text || ' minutes')::interval, now(), now())
    on conflict (pricecharting_id) do update set
      status = case when pricecharting_image_cache.attempts >= 4 then 'failed' else 'pending' end,
      attempts = pricecharting_image_cache.attempts + 1,
      error_message = excluded.error_message,
      last_attempt_at = now(),
      next_attempt_at = excluded.next_attempt_at,
      updated_at = now()
  `, [input.priceChartingId, input.errorMessage.slice(0, 1000), retryAfterMinutes]);
}

export async function getAuditLog(db: PGlite, businessId = demoBusinessId) {
  const result = await db.query<Record<string, unknown>>(`
    select a.id, a.action, a.entity_type, a.entity_id, a.before_data, a.after_data, a.created_at, u.display_name as actor_name
    from audit_log a
    left join app_users u on u.id = a.actor_user_id
    where a.business_id = $1
    order by a.created_at desc
    limit 100
  `, [businessId]);
  return {
    audit: result.rows.map((row) => ({
      id: String(row.id),
      action: String(row.action),
      entityType: String(row.entity_type),
      entityId: String(row.entity_id),
      beforeData: parseJsonObject(row.before_data),
      afterData: parseJsonObject(row.after_data),
      createdAt: String(row.created_at),
      actorName: String(row.actor_name || "")
    }))
  };
}

// Apply the verified Mault subtype before LIMIT; masking the wrong winner afterwards loses valid prices.
const maultTcgSubtypeFilter = `and (
  coalesce(mault_reference.reference_links->>'managed','false') <> 'true'
  or coalesce(mault_reference.reference_links->>'anchorId','') <> coalesce(pc_identifier.external_id,'')
  or exists(select 1 from jsonb_array_elements_text(coalesce(mault_reference.reference_links->'tcgSubtypes','[]'::jsonb)) allowed
    where allowed=trim(regexp_replace(lower(candidate_price.sub_type_name),'[^a-z0-9]+',' ','g')))
)`;

export async function listStock(db: PGlite): Promise<{ summary: DbStockSummary; items: DbStockRow[] }> {
  const result = await db.query<Record<string, unknown>>(`
    select
      ii.id,
      ii.business_id,
      ii.owner_user_id,
      coalesce(owner_user.display_name, 'UltimoTurno') as owner_name,
      ii.sku,
      ii.location,
      ii.intake_batch,
      ii.inventory_status,
      ii.tags, ii.purchase_cost, ii.purchase_currency,
      ii.item_kind,
      ii.quantity_on_hand,
      ii.quantity_reserved,
      ii.active,
      ii.storefront_published,
      case when ii.inventory_status = 'not_for_sale' then 0 else greatest(0, ii.quantity_on_hand - ii.quantity_reserved) end as available_quantity,
      case when ii.inventory_status = 'not_for_sale' then 0 else least(greatest(0, ii.quantity_on_hand - ii.quantity_reserved), greatest(0, coalesce(assigned_stock.remaining_quantity, 0) - coalesce(assigned_orders.reserved_quantity, 0)))::integer end as assigned_quantity,
      case when ii.inventory_status = 'not_for_sale' then 0 else greatest(0, ii.quantity_on_hand - ii.quantity_reserved - greatest(0, coalesce(assigned_stock.remaining_quantity, 0) - coalesce(assigned_orders.reserved_quantity, 0)))::integer end as free_quantity,
      coalesce(cp.price_ars, 0) as price_ars,
      cp.price_usd,
      coalesce(pc_identifier.external_id, '') as pricecharting_id,
      coalesce(pc_identifier.external_url, pce.canonical_url, '') as pricecharting_url,
      pce.loose_price_usd as pricecharting_loose_price_usd,
      mault_reference.reference_links as mault_reference_links,
      coalesce(nullif(cie.tcgplayer_product_id, ''), substring(pc_identifier.external_id from '^tcgcsv-([0-9]+)$'), nullif(tcg_image.product_id, ''), nullif(sibling_tcg.tcgplayer_product_id, ''), '') as tcgplayer_product_id,
      coalesce(nullif(cie.tcgplayer_url, ''), nullif(sibling_tcg.tcgplayer_url, ''),
        case when coalesce(tcg_image.product_id, '') <> '' then 'https://www.tcgplayer.com/product/' || tcg_image.product_id else '' end, '') as tcgplayer_url,
      coalesce(tpce.sub_type_name, '') as tcgplayer_sub_type_name,
      tpce.low_price_usd as tcgplayer_low_price_usd,
      tpce.mid_price_usd as tcgplayer_mid_price_usd,
      tpce.high_price_usd as tcgplayer_high_price_usd,
      tpce.market_price_usd as tcgplayer_market_price_usd,
      tpce.direct_low_price_usd as tcgplayer_direct_low_price_usd,
      cpc.price_usd as coolstuff_price_usd,
      coalesce(cpc.coolstuff_url, cie.coolstuff_url, '') as coolstuff_url,
      latest_purchase.unit_cost_ars as last_purchase_ars,
      latest_purchase.created_at as last_purchase_at,
      p.id as product_id,
      p.name as product_name,
      p.expansion,
      p.card_number,
      p.image_url,
      v.id as variant_id,
      v.language,
      v.condition,
      v.finish,
      v.grading_company,
      v.grade,
      v.grading_cert,
      coalesce(identifier_data.identifiers, '[]'::json) as identifiers
    from inventory_items ii
    left join app_users owner_user on owner_user.id = ii.owner_user_id and owner_user.business_id = ii.business_id
    left join (
      select business_id, inventory_item_id, sum(greatest(0, quantity_assigned - quantity_sold - quantity_returned))::integer as remaining_quantity
      from reseller_stock_assignments group by business_id, inventory_item_id
    ) assigned_stock on assigned_stock.business_id = ii.business_id and assigned_stock.inventory_item_id = ii.id
    left join (
      select s.business_id, si.inventory_item_id, sum(si.quantity)::integer as reserved_quantity
      from sales s join sale_items si on si.sale_id = s.id and si.business_id = s.business_id
      where s.sale_type = 'reservation' and s.status in ('pending', 'packed') and s.assigned_reseller_user_id is not null
      group by s.business_id, si.inventory_item_id
    ) assigned_orders on assigned_orders.business_id = ii.business_id and assigned_orders.inventory_item_id = ii.id
    join card_products p on p.id = ii.product_id
    join card_variants v on v.id = ii.variant_id
    left join current_prices cp on cp.inventory_item_id = ii.id
    left join lateral (
      select mc.reference_links from mault_copies mc where mc.business_id=ii.business_id and mc.inventory_item_id=ii.id
      and mc.applied_at is not null order by mc.applied_at desc,mc.copy_id limit 1
    ) mault_reference on true
    left join lateral (
      select ei.external_id, ei.external_url
      from external_identifiers ei
      join external_sources es on es.id = ei.source_id
      where ei.business_id = ii.business_id
        and es.name = 'pricecharting'
        and (ei.product_id = p.id or ei.variant_id = v.id)
      order by case when ei.variant_id = v.id then 0 else 1 end, ei.id
      limit 1
    ) pc_identifier on true
    left join pricecharting_cache_entries pce on pce.pricecharting_id = pc_identifier.external_id
    left join pricecharting_image_cache pic on pic.pricecharting_id = pc_identifier.external_id
    left join card_index_entries cie on cie.pricecharting_id = pc_identifier.external_id
    left join lateral (
      select coalesce(
        substring(coalesce(p.image_url, '') from '/product/([0-9]+)'),
        substring(coalesce(pic.source_image_url, '') from '/product/([0-9]+)')
      ) as product_id
    ) tcg_image on true
    left join lateral (
      select candidate_cie.tcgplayer_product_id, candidate_cie.tcgplayer_url
      from card_index_entries candidate_cie
      join pricecharting_cache_entries candidate_pce on candidate_pce.pricecharting_id = candidate_cie.pricecharting_id
      where coalesce(candidate_cie.tcgplayer_product_id, '') <> ''
        and coalesce(cie.tcgplayer_product_id, '') = ''
        and coalesce(tcg_image.product_id, '') = ''
        and candidate_pce.language_group = pce.language_group
        and candidate_pce.normalized_expansion = pce.normalized_expansion
        and (
          case
            when lower(regexp_replace(split_part(coalesce(candidate_pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')) ~ '^[0-9]+$'
              then coalesce(nullif(ltrim(lower(regexp_replace(split_part(coalesce(candidate_pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')), '0'), ''), '0')
            else lower(regexp_replace(split_part(coalesce(candidate_pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g'))
          end
        ) = (
          case
            when lower(regexp_replace(split_part(coalesce(pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')) ~ '^[0-9]+$'
              then coalesce(nullif(ltrim(lower(regexp_replace(split_part(coalesce(pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')), '0'), ''), '0')
            else lower(regexp_replace(split_part(coalesce(pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g'))
          end
        )
        and regexp_replace(lower(candidate_pce.product_name), '\\s*\\[[^]]+\\]\\s*$', '') =
            regexp_replace(lower(pce.product_name), '\\s*\\[[^]]+\\]\\s*$', '')
      order by case when candidate_pce.product_name !~ '\\[' then 0 else 1 end,
        candidate_cie.match_confidence desc, candidate_cie.updated_at desc
      limit 1
    ) sibling_tcg on true
    left join lateral (
      select pi.unit_cost_ars, pu.created_at
      from purchase_items pi
      join purchases pu on pu.id = pi.purchase_id
      where pi.inventory_item_id = ii.id and pu.status = 'received'
      order by pu.created_at desc
      limit 1
    ) latest_purchase on true
    left join lateral (
      select *
      from tcgplayer_price_cache_entries candidate_price
      where candidate_price.tcgplayer_product_id = coalesce(nullif(cie.tcgplayer_product_id, ''), substring(pc_identifier.external_id from '^tcgcsv-([0-9]+)$'), nullif(tcg_image.product_id, ''), nullif(sibling_tcg.tcgplayer_product_id, ''))
        ${maultTcgSubtypeFilter}
        and (lower(v.finish) not like '%cosmos%' or lower(candidate_price.sub_type_name) like '%cosmos%' or lower(candidate_price.sub_type_name) = 'holofoil')
        and (lower(v.finish) not like '%master%ball%' or lower(candidate_price.sub_type_name) like '%master%ball%' or lower(candidate_price.sub_type_name) = 'holofoil')
        and (lower(v.finish) not like '%poke%ball%' or lower(candidate_price.sub_type_name) like '%poke%ball%' or lower(candidate_price.sub_type_name) = 'holofoil')
      order by case
        when lower(v.finish) like '%reverse%' and lower(candidate_price.sub_type_name) like '%reverse%' then 0
        when lower(v.finish) like '%1st%edition%' and lower(candidate_price.sub_type_name) like '%1st%edition%' then 0
        when lower(v.finish) like '%holo%' and lower(v.finish) not like '%reverse%' and lower(candidate_price.sub_type_name) like '%holo%' and lower(candidate_price.sub_type_name) not like '%reverse%' then 0
        when lower(v.finish) not like '%reverse%' and lower(v.finish) not like '%holo%' and lower(candidate_price.sub_type_name) like '%unlimited%' then 0
        when lower(v.finish) not like '%reverse%' and lower(v.finish) not like '%holo%' and lower(candidate_price.sub_type_name) = 'normal' then 1
        when lower(candidate_price.sub_type_name) = 'normal' then 1
        -- A card without a reverse tag must not take the (usually pricier) Reverse Holofoil price.
        when lower(v.finish) not like '%reverse%' and lower(candidate_price.sub_type_name) like '%reverse%' then 3
        else 2
      end, candidate_price.market_price_usd desc nulls last
      limit 1
    ) tpce on true
    left join coolstuff_price_cache cpc
      on cpc.pricecharting_id = pc_identifier.external_id
      and lower(cpc.condition) = lower(v.condition)
      and lower(cpc.finish) = lower(v.finish)
      and cpc.status = 'matched'
    left join lateral (
      select json_agg(json_build_object(
        'source', es.name,
        'externalId', ei.external_id,
        'url', ei.external_url
      ) order by es.name, ei.id) as identifiers
      from external_identifiers ei
      join external_sources es on es.id = ei.source_id
      where ei.business_id = ii.business_id and ei.product_id = p.id
    ) identifier_data on true
    where ii.business_id = $1
    order by p.name, v.language, v.condition
  `, [demoBusinessId]);

  const items = result.rows.map((row) => toStockRow(row));
  await attachInventoryFolderValues(db, demoBusinessId, items);
  await attachInventoryCardTypes(db, items);
  return { summary: summarizeDbStock(items), items };
}

export async function getInventoryItem(db: PGlite, id: string, businessId = demoBusinessId): Promise<DbStockRow | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const stock = await listStockInternal(db, businessId, id);
  return stock.items[0] || null;
}

export async function listStockForBusiness(db: PGlite, businessId: string): Promise<{ summary: DbStockSummary; items: DbStockRow[] }> {
  const previousBusinessId = demoBusinessId;
  void previousBusinessId;
  return listStockInternal(db, businessId);
}

export async function getInventoryItemsForActor(db: PGlite, ids: string[], actor: AuthenticatedUser): Promise<DbStockRow[]> {
  if (!actor.roles?.some(role => role === "admin" || role === "stock_owner")) throw Object.assign(new Error("No autorizado."), { statusCode: 403 });
  if (!Array.isArray(ids) || !ids.length || ids.length > 64 || ids.some(id => typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) throw Object.assign(new Error("Seleccion de inventario invalida."), { statusCode: 400 });
  const normalized = [...new Set(ids.map(id => id.toLowerCase()))];
  const stock = await listStockInternal(db, actor.businessId, normalized);
  const items = actor.roles.includes("admin") ? stock.items : stock.items.filter(item => item.ownerUserId === actor.id);
  if (items.length !== normalized.length) throw Object.assign(new Error("Una carta seleccionada no esta disponible o no pertenece a este inventario."), { statusCode: 404 });
  const byId = new Map(items.map(item => [item.id, item]));
  return normalized.map(id => byId.get(id)!);
}

export async function listStockForActor(db: PGlite, actor: AuthenticatedUser): Promise<{ summary: DbStockSummary; items: DbStockRow[] }> {
  const stock = await listStockInternal(db, actor.businessId);
  if (!actor.roles?.includes("stock_owner") || actor.roles.includes("admin")) return stock;
  const items = stock.items.filter((item) => item.ownerUserId === actor.id);
  return { summary: summarizeDbStock(items), items };
}

// Playable cards ("jugables" tag) sell at the tournament price from CoolStuff; collection cards at TCGplayer market.
function inventoryReferencePrice(item: DbStockRow): { usd: number; source: "pricecharting" | "tcgplayer" | "coolstuff"; label: string } | null {
  const coolstuffUsd = Number(item.priceReferences.coolstuff.usd || 0);
  if (coolstuffUsd > 0 && /jugable/i.test(item.tags || "")) return { usd: coolstuffUsd, source: "coolstuff", label: "CoolStuff (jugable)" };
  const tcgplayer = item.priceReferences.tcgplayer;
  const tcgplayerUsd = [tcgplayer.marketPriceUsd, tcgplayer.usd, tcgplayer.midPriceUsd, tcgplayer.lowPriceUsd, tcgplayer.directLowPriceUsd, tcgplayer.highPriceUsd]
    .map((value) => Number(value || 0))
    .find((value) => value > 0) || 0;
  if (tcgplayerUsd > 0) return { usd: tcgplayerUsd, source: "tcgplayer", label: tcgplayer.subTypeName ? `TCGplayer ${tcgplayer.subTypeName}` : "TCGplayer" };
  const priceChartingUsd = Number(item.priceReferences.priceCharting.usd || 0);
  if (priceChartingUsd > 0) return { usd: priceChartingUsd, source: "pricecharting", label: "PriceCharting" };
  return null;
}

function recommendedInventorySalePriceArs(referenceUsd: number, blueRateSell: number): number {
  const converted = referenceUsd * blueRateSell;
  if (!Number.isFinite(converted) || converted <= 0) return minimumSalePriceArs;
  return Math.max(minimumSalePriceArs, Math.ceil(converted / 100) * 100);
}

export async function previewInventorySalePriceRepair(
  db: PGlite,
  businessId: string,
  input: { scope?: InventoryPriceRepairScope; blueRateSell: number; limit?: number }
): Promise<InventoryPriceRepairPreview> {
  const scope: InventoryPriceRepairScope = input.scope === "all" || input.scope === "opportunities" ? input.scope : "floor";
  const blueRateSell = Math.max(1, Number(input.blueRateSell || 0));
  const limit = Math.max(1, Math.min(500, Math.floor(Number(input.limit || 100))));
  const stock = await listStockForBusiness(db, businessId);
  let withoutReference = 0;
  const allCandidates: InventoryPriceRepairCandidate[] = [];
  for (const item of stock.items) {
    const reference = inventoryReferencePrice(item);
    if (!reference) {
      withoutReference += 1;
      continue;
    }
    const currentArs = Math.max(0, Number(item.priceArs || 0));
    const suggestedArs = recommendedInventorySalePriceArs(reference.usd, blueRateSell);
    const differenceArs = suggestedArs - currentArs;
    // Opportunities: cards in stock sold at least 20% (and $500) below their reference.
    const shouldRepair = scope === "floor"
      ? currentArs <= minimumSalePriceArs && differenceArs > 0
      : scope === "opportunities"
        ? item.quantityOnHand > 0 && differenceArs >= 500 && suggestedArs >= currentArs * 1.2
        : Math.abs(differenceArs) >= 100;
    if (!shouldRepair) continue;
    allCandidates.push({
      inventoryItemId: item.id,
      sku: item.sku,
      name: item.product.name,
      expansion: item.product.expansion,
      number: item.product.number || "",
      imageUrl: item.product.imageUrl || "",
      currentArs,
      currentUsd: item.priceUsd,
      referenceUsd: reference.usd,
      referenceSource: reference.source,
      referenceLabel: reference.label,
      suggestedArs,
      suggestedUsd: Math.round((suggestedArs / blueRateSell) * 100) / 100,
      differenceArs
    });
  }
  allCandidates.sort((left, right) => {
    if (scope === "opportunities") return right.differenceArs - left.differenceArs || left.name.localeCompare(right.name);
    const leftFloor = left.currentArs <= minimumSalePriceArs ? 0 : 1;
    const rightFloor = right.currentArs <= minimumSalePriceArs ? 0 : 1;
    return leftFloor - rightFloor || Math.abs(right.differenceArs) - Math.abs(left.differenceArs) || left.name.localeCompare(right.name);
  });
  return {
    scope,
    blueRateSell,
    totalStockItems: stock.items.length,
    totalCandidates: allCandidates.length,
    withoutReference,
    increases: allCandidates.filter((candidate) => candidate.differenceArs > 0).length,
    decreases: allCandidates.filter((candidate) => candidate.differenceArs < 0).length,
    totalDifferenceArs: allCandidates.reduce((sum, candidate) => sum + candidate.differenceArs, 0),
    priceChartingCandidates: allCandidates.filter((candidate) => candidate.referenceSource === "pricecharting").length,
    tcgplayerCandidates: allCandidates.filter((candidate) => candidate.referenceSource === "tcgplayer").length,
    coolstuffCandidates: allCandidates.filter((candidate) => candidate.referenceSource === "coolstuff").length,
    candidates: allCandidates.slice(0, limit)
  };
}

export async function repairInventorySalePrices(
  db: PGlite,
  input: { scope?: InventoryPriceRepairScope; blueRateSell: number; limit?: number },
  actor: AuthenticatedUser
): Promise<{ updated: number; applied: InventoryPriceRepairCandidate[]; preview: InventoryPriceRepairPreview }> {
  if (!inventoryTransactions.has(db)) return inventoryTransaction(db, (connection) => repairInventorySalePrices(connection, input, actor));
  const limit = Math.max(1, Math.min(250, Math.floor(Number(input.limit || 100))));
  const before = await previewInventorySalePriceRepair(db, actor.businessId, { ...input, limit });
  const candidates = before.candidates.slice(0, limit);
  if (!candidates.length) return { updated: 0, applied: [], preview: before };
  const params: unknown[] = [];
  const values = candidates.map((candidate, index) => {
    const offset = index * 4;
    params.push(candidate.inventoryItemId, actor.businessId, candidate.suggestedArs, candidate.suggestedUsd);
    return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, false)`;
  });
  await db.query(`
    insert into current_prices (inventory_item_id, business_id, price_ars, price_usd, manual_override)
    values ${values.join(", ")}
    on conflict (inventory_item_id) do update set
      price_ars = excluded.price_ars,
      price_usd = excluded.price_usd,
      manual_override = false,
      updated_at = now()
  `, params);
  const runId = crypto.randomUUID();
  await writeAudit(db, actor, "inventory.prices.repair", "inventory_price_batch", runId, {
    scope: before.scope,
    blueRateSell: before.blueRateSell,
    candidates: candidates.map((candidate) => ({ inventoryItemId: candidate.inventoryItemId, priceArs: candidate.currentArs }))
  }, {
    updated: candidates.length,
    candidates: candidates.map((candidate) => ({ inventoryItemId: candidate.inventoryItemId, priceArs: candidate.suggestedArs, source: candidate.referenceSource }))
  });
  const preview = await previewInventorySalePriceRepair(db, actor.businessId, { ...input, limit });
  return { updated: candidates.length, applied: candidates, preview };
}

async function listStockInternal(db: PGlite, businessId: string, inventoryItemId?: string | string[]): Promise<{ summary: DbStockSummary; items: DbStockRow[] }> {
  const result = await db.query<Record<string, unknown>>(`
    select
      ii.id,
      ii.business_id,
      ii.owner_user_id,
      coalesce(owner_user.display_name, 'UltimoTurno') as owner_name,
      ii.sku,
      ii.location,
      ii.intake_batch,
      ii.inventory_status,
      ii.tags, ii.purchase_cost, ii.purchase_currency,
      ii.item_kind,
      ii.quantity_on_hand,
      ii.quantity_reserved,
      ii.active,
      ii.storefront_published,
      case when ii.inventory_status = 'not_for_sale' then 0 else greatest(0, ii.quantity_on_hand - ii.quantity_reserved) end as available_quantity,
      case when ii.inventory_status = 'not_for_sale' then 0 else least(greatest(0, ii.quantity_on_hand - ii.quantity_reserved), greatest(0, coalesce(assigned_stock.remaining_quantity, 0) - coalesce(assigned_orders.reserved_quantity, 0)))::integer end as assigned_quantity,
      case when ii.inventory_status = 'not_for_sale' then 0 else greatest(0, ii.quantity_on_hand - ii.quantity_reserved - greatest(0, coalesce(assigned_stock.remaining_quantity, 0) - coalesce(assigned_orders.reserved_quantity, 0)))::integer end as free_quantity,
      coalesce(cp.price_ars, 0) as price_ars,
      cp.price_usd,
      coalesce(pc_identifier.external_id, '') as pricecharting_id,
      coalesce(pc_identifier.external_url, pce.canonical_url, '') as pricecharting_url,
      pce.loose_price_usd as pricecharting_loose_price_usd,
      mault_reference.reference_links as mault_reference_links,
      coalesce(nullif(cie.tcgplayer_product_id, ''), substring(pc_identifier.external_id from '^tcgcsv-([0-9]+)$'), nullif(tcg_image.product_id, ''), nullif(sibling_tcg.tcgplayer_product_id, ''), '') as tcgplayer_product_id,
      coalesce(nullif(cie.tcgplayer_url, ''), nullif(sibling_tcg.tcgplayer_url, ''),
        case when coalesce(tcg_image.product_id, '') <> '' then 'https://www.tcgplayer.com/product/' || tcg_image.product_id else '' end, '') as tcgplayer_url,
      coalesce(tpce.sub_type_name, '') as tcgplayer_sub_type_name,
      tpce.low_price_usd as tcgplayer_low_price_usd,
      tpce.mid_price_usd as tcgplayer_mid_price_usd,
      tpce.high_price_usd as tcgplayer_high_price_usd,
      tpce.market_price_usd as tcgplayer_market_price_usd,
      tpce.direct_low_price_usd as tcgplayer_direct_low_price_usd,
      cpc.price_usd as coolstuff_price_usd,
      coalesce(cpc.coolstuff_url, cie.coolstuff_url, '') as coolstuff_url,
      latest_purchase.unit_cost_ars as last_purchase_ars,
      latest_purchase.created_at as last_purchase_at,
      p.id as product_id,
      p.name as product_name,
      p.expansion,
      p.card_number,
      p.image_url,
      v.id as variant_id,
      v.language,
      v.condition,
      v.finish,
      v.grading_company,
      v.grade,
      v.grading_cert,
      coalesce(identifier_data.identifiers, '[]'::json) as identifiers
    from inventory_items ii
    left join app_users owner_user on owner_user.id = ii.owner_user_id and owner_user.business_id = ii.business_id
    left join (
      select business_id, inventory_item_id, sum(greatest(0, quantity_assigned - quantity_sold - quantity_returned))::integer as remaining_quantity
      from reseller_stock_assignments
      where business_id = $1 ${inventoryItemId ? "and inventory_item_id = any($2::uuid[])" : ""}
      group by business_id, inventory_item_id
    ) assigned_stock on assigned_stock.business_id = ii.business_id and assigned_stock.inventory_item_id = ii.id
    left join (
      select s.business_id, si.inventory_item_id, sum(si.quantity)::integer as reserved_quantity
      from sales s join sale_items si on si.sale_id = s.id and si.business_id = s.business_id
      where s.sale_type = 'reservation' and s.status in ('pending', 'packed') and s.assigned_reseller_user_id is not null
        and s.business_id = $1 ${inventoryItemId ? "and si.inventory_item_id = any($2::uuid[])" : ""}
      group by s.business_id, si.inventory_item_id
    ) assigned_orders on assigned_orders.business_id = ii.business_id and assigned_orders.inventory_item_id = ii.id
    join card_products p on p.id = ii.product_id
    join card_variants v on v.id = ii.variant_id
    left join current_prices cp on cp.inventory_item_id = ii.id
    left join lateral (
      select mc.reference_links from mault_copies mc where mc.business_id=ii.business_id and mc.inventory_item_id=ii.id
      and mc.applied_at is not null order by mc.applied_at desc,mc.copy_id limit 1
    ) mault_reference on true
    left join lateral (
      select ei.external_id, ei.external_url
      from external_identifiers ei
      join external_sources es on es.id = ei.source_id
      where ei.business_id = ii.business_id
        and es.name = 'pricecharting'
        and (ei.product_id = p.id or ei.variant_id = v.id)
      order by case when ei.variant_id = v.id then 0 else 1 end, ei.id
      limit 1
    ) pc_identifier on true
    left join pricecharting_cache_entries pce on pce.pricecharting_id = pc_identifier.external_id
    left join pricecharting_image_cache pic on pic.pricecharting_id = pc_identifier.external_id
    left join card_index_entries cie on cie.pricecharting_id = pc_identifier.external_id
    left join lateral (
      select coalesce(
        substring(coalesce(p.image_url, '') from '/product/([0-9]+)'),
        substring(coalesce(pic.source_image_url, '') from '/product/([0-9]+)')
      ) as product_id
    ) tcg_image on true
    left join lateral (
      select candidate_cie.tcgplayer_product_id, candidate_cie.tcgplayer_url
      from card_index_entries candidate_cie
      join pricecharting_cache_entries candidate_pce on candidate_pce.pricecharting_id = candidate_cie.pricecharting_id
      where coalesce(candidate_cie.tcgplayer_product_id, '') <> ''
        and coalesce(cie.tcgplayer_product_id, '') = ''
        and coalesce(tcg_image.product_id, '') = ''
        and candidate_pce.language_group = pce.language_group
        and candidate_pce.normalized_expansion = pce.normalized_expansion
        and (
          case
            when lower(regexp_replace(split_part(coalesce(candidate_pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')) ~ '^[0-9]+$'
              then coalesce(nullif(ltrim(lower(regexp_replace(split_part(coalesce(candidate_pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')), '0'), ''), '0')
            else lower(regexp_replace(split_part(coalesce(candidate_pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g'))
          end
        ) = (
          case
            when lower(regexp_replace(split_part(coalesce(pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')) ~ '^[0-9]+$'
              then coalesce(nullif(ltrim(lower(regexp_replace(split_part(coalesce(pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g')), '0'), ''), '0')
            else lower(regexp_replace(split_part(coalesce(pce.card_number, ''), '/', 1), '[^a-zA-Z0-9]+', '', 'g'))
          end
        )
        and regexp_replace(lower(candidate_pce.product_name), '\\s*\\[[^]]+\\]\\s*$', '') =
            regexp_replace(lower(pce.product_name), '\\s*\\[[^]]+\\]\\s*$', '')
      order by case when candidate_pce.product_name !~ '\\[' then 0 else 1 end,
        candidate_cie.match_confidence desc, candidate_cie.updated_at desc
      limit 1
    ) sibling_tcg on true
    left join lateral (
      select pi.unit_cost_ars, pu.created_at
      from purchase_items pi
      join purchases pu on pu.id = pi.purchase_id
      where pi.inventory_item_id = ii.id and pu.status = 'received'
      order by pu.created_at desc
      limit 1
    ) latest_purchase on true
    left join lateral (
      select *
      from tcgplayer_price_cache_entries candidate_price
      where candidate_price.tcgplayer_product_id = coalesce(nullif(cie.tcgplayer_product_id, ''), substring(pc_identifier.external_id from '^tcgcsv-([0-9]+)$'), nullif(tcg_image.product_id, ''), nullif(sibling_tcg.tcgplayer_product_id, ''))
        ${maultTcgSubtypeFilter}
        and (lower(v.finish) not like '%cosmos%' or lower(candidate_price.sub_type_name) like '%cosmos%' or lower(candidate_price.sub_type_name) = 'holofoil')
        and (lower(v.finish) not like '%master%ball%' or lower(candidate_price.sub_type_name) like '%master%ball%' or lower(candidate_price.sub_type_name) = 'holofoil')
        and (lower(v.finish) not like '%poke%ball%' or lower(candidate_price.sub_type_name) like '%poke%ball%' or lower(candidate_price.sub_type_name) = 'holofoil')
      order by case
        when lower(v.finish) like '%reverse%' and lower(candidate_price.sub_type_name) like '%reverse%' then 0
        when lower(v.finish) like '%1st%edition%' and lower(candidate_price.sub_type_name) like '%1st%edition%' then 0
        when lower(v.finish) like '%holo%' and lower(v.finish) not like '%reverse%' and lower(candidate_price.sub_type_name) like '%holo%' and lower(candidate_price.sub_type_name) not like '%reverse%' then 0
        when lower(v.finish) not like '%reverse%' and lower(v.finish) not like '%holo%' and lower(candidate_price.sub_type_name) like '%unlimited%' then 0
        when lower(v.finish) not like '%reverse%' and lower(v.finish) not like '%holo%' and lower(candidate_price.sub_type_name) = 'normal' then 1
        when lower(candidate_price.sub_type_name) = 'normal' then 1
        -- A card without a reverse tag must not take the (usually pricier) Reverse Holofoil price.
        when lower(v.finish) not like '%reverse%' and lower(candidate_price.sub_type_name) like '%reverse%' then 3
        else 2
      end, candidate_price.market_price_usd desc nulls last
      limit 1
    ) tpce on true
    left join coolstuff_price_cache cpc
      on cpc.pricecharting_id = pc_identifier.external_id
      and lower(cpc.condition) = lower(v.condition)
      and lower(cpc.finish) = lower(v.finish)
      and cpc.status = 'matched'
    left join lateral (
      select json_agg(json_build_object(
        'source', es.name,
        'externalId', ei.external_id,
        'url', ei.external_url
      ) order by es.name, ei.id) as identifiers
      from external_identifiers ei
      join external_sources es on es.id = ei.source_id
      where ei.business_id = ii.business_id and ei.product_id = p.id
    ) identifier_data on true
    where ii.business_id = $1
      ${inventoryItemId ? "and ii.id = any($2::uuid[])" : ""}
    order by p.name, v.language, v.condition
  `, inventoryItemId ? [businessId, Array.isArray(inventoryItemId) ? inventoryItemId : [inventoryItemId]] : [businessId]);
  const items = result.rows.map((row) => toStockRow(row));
  await attachInventoryFolderValues(db, businessId, items);
  await attachInventoryCardTypes(db, items);
  return { summary: summarizeDbStock(items), items };
}

export async function classifyCatalogReferences(db: PGlite, references: Array<{ name: string; expansion: string; number?: string; languageGroup?: string; entryKey?: string; priceChartingId?: string; tcgplayerProductId?: string }>): Promise<CardClassification[]> {
  const pcIds = [...new Set(references.map((entry) => entry.priceChartingId).filter(Boolean))];
  const tcgIds = [...new Set(references.map((entry) => entry.tcgplayerProductId).filter(Boolean))];
  const result = pcIds.length || tcgIds.length ? await db.query<Record<string, unknown>>(`
    select pricecharting_id, tcgplayer_product_id, evidence_json
    from card_index_entries
    where (pricecharting_id = any($1::text[]) or tcgplayer_product_id = any($2::text[]))
      and review_status <> 'rejected'
      and match_status not in ('weak_match', 'conflict')
      and (pricecharting_id like 'tcgcsv-%' or match_status in ('matched', 'manual'))
  `, [pcIds, tcgIds]) : { rows: [] };
  const byPc = new Map<string, unknown[]>();
  const byTcg = new Map<string, unknown[]>();
  for (const row of result.rows) {
    const metadata = parseJsonObject(row.evidence_json);
    for (const [map, id] of [[byPc, String(row.pricecharting_id || '')], [byTcg, String(row.tcgplayer_product_id || '')]] as const) {
      if (id) map.set(id, [...(map.get(id) || []), metadata]);
    }
  }
  return references.map((entry) => classifyCard({ ...entry, metadata: [
    ...(byPc.get(entry.priceChartingId || '') || []), ...(byTcg.get(entry.tcgplayerProductId || '') || [])
  ] }));
}

async function attachInventoryCardTypes(db: PGlite, items: DbStockRow[]) {
  if (!items.length) return;
  const overrides = await db.query<{ id: string; card_type_override: CardType | null }>(
    'select id, card_type_override from inventory_items where id = any($1::uuid[])', [items.map((item) => item.id)]
  );
  const manual = new Map(overrides.rows.map((row) => [row.id, row.card_type_override]));
  const types = await classifyCatalogReferences(db, items.map((item) => ({
    name: item.product.name, expansion: item.product.expansion, number: item.product.number,
    languageGroup: inferLanguageGroup(item.product.expansion, item.product.name, '', inventoryCardLanguage(item.variant.language)),
    priceChartingId: item.priceReferences?.priceCharting.priceChartingId,
    tcgplayerProductId: item.priceReferences?.tcgplayer.productId
  })));
  items.forEach((item, index) => {
    if (item.itemKind === 'folder') return;
    item.cardTypeOverride = manual.get(item.id) || null;
    Object.assign(item, item.cardTypeOverride ? { cardType: item.cardTypeOverride, cardTypeSource: 'manual' } : types[index]);
  });
}

function inventoryCardLanguage(language: string): string {
  const value = language.trim().toLowerCase();
  if (['en', 'english', 'ingles'].includes(value)) return 'english';
  if (['jp', 'ja', 'japanese', 'japones'].includes(value)) return 'japanese';
  if (['cn', 'zh', 'chinese', 'chino'].includes(value)) return 'chinese';
  return value;
}

async function attachInventoryFolderValues(db: PGlite, businessId: string, items: DbStockRow[]) {
  const folderIds = items.filter(item => item.itemKind === "folder").map(item => item.id);
  if (!folderIds.length) return;
  const result = await db.query<Record<string, unknown>>(`
    select ii.id, coalesce(sum(fe.quantity), 0)::integer as total_cards,
      coalesce(sum(fe.quantity) filter (where fe.id is not null and pce.loose_price_usd is null), 0)::integer as missing_prices,
      coalesce(sum(fe.quantity * pce.loose_price_usd), 0) as value_usd,
      min(pce.imported_at) as updated_at
    from inventory_items ii
    left join inventory_folder_entries fe on fe.inventory_item_id = ii.id and fe.business_id = ii.business_id
    left join pricecharting_cache_entries pce on pce.pricecharting_id = fe.pricecharting_id
    where ii.business_id = $1 and ii.item_kind = 'folder'
      and ii.id = any($2::uuid[])
    group by ii.id
  `, [businessId, folderIds]);
  const values = new Map(result.rows.map((row) => [String(row.id), {
    totalCards: Number(row.total_cards), missingPrices: Number(row.missing_prices),
    valueUsd: Number(row.value_usd), valueArs: 0, updatedAt: String(row.updated_at || "")
  }]));
  for (const item of items) {
    item.itemKind = values.has(item.id) ? "folder" : "standard";
    if (values.has(item.id)) item.folder = values.get(item.id);
  }
  const rate = Number(process.env.ULTIMOTURNO_BLUE_RATE_ARS || 1540);
  for (const item of items) if (item.folder) item.folder.valueArs = Math.round(item.folder.valueUsd * rate * 100) / 100;
}

export function revalueInventoryFolders(stock: { items: DbStockRow[]; summary: DbStockSummary }, rate: number) {
  const items = stock.items.map((item) => item.folder ? {
    ...item, folder: { ...item.folder, valueArs: Math.round(item.folder.valueUsd * rate * 100) / 100 }
  } : item);
  // Keep the USD reference separate from the manually chosen sale price.
  return { items, summary: summarizeDbStock(items) };
}

async function assertInventoryFolder(db: PGlite, inventoryItemId: string, actor: AuthenticatedUser, editing = false) {
  const result = await db.query<{ item_kind: string; owner_user_id: string; quantity_reserved: number; quantity_on_hand: number }>(
    `select item_kind, owner_user_id, quantity_reserved, quantity_on_hand from inventory_items where id = $1 and business_id = $2 ${editing ? "for update" : ""}`,
    [inventoryItemId, actor.businessId]
  );
  const item = result.rows[0];
  if (!item || item.item_kind !== "folder") throw new Error("No se encontro la carpeta.");
  if (actor.roles && !actor.roles.includes("admin") && item.owner_user_id !== actor.id) throw new Error("No podes modificar stock de otro propietario.");
  if (editing) {
    if (item.quantity_reserved || !item.quantity_on_hand) throw new Error("La carpeta esta reservada o vendida; su contenido no se puede cambiar.");
    const assigned = await db.query("select 1 from reseller_stock_assignments where inventory_item_id = $1 and business_id = $2 and quantity_assigned > quantity_sold + quantity_returned limit 1", [inventoryItemId, actor.businessId]);
    if (assigned.rows.length) throw new Error("La carpeta esta asignada; su contenido no se puede cambiar.");
  }
}

export async function getInventoryFolderContents(db: PGlite, inventoryItemId: string, actor: AuthenticatedUser): Promise<InventoryFolderEntry[]> {
  await assertInventoryFolder(db, inventoryItemId, actor);
  const result = await db.query<Record<string, unknown>>(`
    select fe.*, pce.loose_price_usd, pce.language_group, pce.imported_at,
      coalesce(nullif(pic.public_url, ''), nullif(cie.image_url, ''), nullif(pic.source_image_url, ''), nullif(pce.image_url, '')) as image_url,
      coalesce(nullif(cie.image_url, ''), nullif(pic.source_image_url, ''), nullif(pce.image_url, '')) as fallback_image_url
    from inventory_folder_entries fe
    left join pricecharting_cache_entries pce on pce.pricecharting_id = fe.pricecharting_id
    left join pricecharting_image_cache pic on pic.pricecharting_id = fe.pricecharting_id
    left join card_index_entries cie on cie.pricecharting_id = fe.pricecharting_id
    where fe.inventory_item_id = $1 and fe.business_id = $2
    order by case when fe.entry_key like '151:%' then '' else fe.expansion end,
      (fe.card_number = ''), length(ltrim(split_part(fe.card_number, '/', 1), '0')),
      ltrim(split_part(fe.card_number, '/', 1), '0'), fe.finish, fe.name, fe.id
  `, [inventoryItemId, actor.businessId]);
  const types = await classifyCatalogReferences(db, result.rows.map((row) => ({
    name: String(row.name), expansion: String(row.expansion), number: String(row.card_number),
    entryKey: String(row.entry_key), languageGroup: String(row.language_group || 'english'),
    priceChartingId: String(row.pricecharting_id || '')
  })));
  return result.rows.map((row, index) => {
    const checklistImage = !row.pricecharting_id || row.language_group === "english"
      ? masterSet151ImageUrl(String(row.entry_key), String(row.card_number), String(row.expansion)) : "";
    return {
      cardType: types[index].cardType,
      id: String(row.id), priceChartingId: String(row.pricecharting_id || ""), name: String(row.name),
      expansion: String(row.expansion), number: String(row.card_number), finish: String(row.finish), quantity: Number(row.quantity),
      priceUsd: optionalNumber(row.loose_price_usd) ?? null, imageUrl: String(row.image_url || checklistImage),
      imageFallbackUrl: String(row.fallback_image_url || checklistImage), updatedAt: String(row.imported_at || "")
    };
  });
}

export async function saveInventoryFolderEntry(db: PGlite, inventoryItemId: string, input: { id?: string; priceChartingId?: string; quantity: number }, actor: AuthenticatedUser) {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) throw new Error("La cantidad de cartas debe ser un entero positivo.");
  await inventoryTransaction(db, async (connection) => {
    await assertInventoryFolder(connection, inventoryItemId, actor, true);
    const before = input.id ? await connection.query<Record<string, unknown>>("select * from inventory_folder_entries where id = $1 and inventory_item_id = $2 and business_id = $3", [input.id, inventoryItemId, actor.businessId]) : null;
    if (input.id && !before?.rows[0]) throw new Error("No se encontro la carta de la carpeta.");
    const pcId = input.priceChartingId?.trim() || String(before?.rows[0]?.pricecharting_id || "");
    const card = pcId ? await connection.query<Record<string, unknown>>("select * from pricecharting_cache_entries where pricecharting_id = $1", [pcId]) : null;
    if (pcId && !card?.rows[0]) throw new Error("La carta no existe en el catalogo PriceCharting.");
    if (!input.id && !card?.rows[0]) throw new Error("Elegi una carta del catalogo.");
    const duplicate = pcId ? await connection.query<{ id: string }>("select id from inventory_folder_entries where inventory_item_id = $1 and business_id = $2 and pricecharting_id = $3 and ($4::uuid is null or id <> $4::uuid)", [inventoryItemId, actor.businessId, pcId, input.id || null]) : null;
    if (duplicate?.rows[0]) throw new Error("Esta carta ya esta en la carpeta; edita su cantidad.");
    const entryId = input.id || crypto.randomUUID();
    const row = card?.rows[0] || before!.rows[0];
    await connection.query(`
      insert into inventory_folder_entries (id, business_id, inventory_item_id, entry_key, pricecharting_id, name, expansion, card_number, finish, quantity)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      on conflict (id) do update set pricecharting_id = excluded.pricecharting_id, name = excluded.name,
        expansion = excluded.expansion, card_number = excluded.card_number, finish = excluded.finish, quantity = excluded.quantity
    `, [entryId, actor.businessId, inventoryItemId, String(before?.rows[0]?.entry_key || `manual:${entryId}`), pcId || null,
      String(row.product_name || row.name), String(row.expansion_name || row.expansion), String(row.card_number || ""),
      pcId ? finishFromName(String(row.product_name)) || "normal" : String(row.finish), input.quantity]);
    await writeAudit(connection, actor, "inventory.folder.entry.save", "inventory_item", inventoryItemId, before?.rows[0], { entryId, ...input });
  });
  return getInventoryFolderContents(db, inventoryItemId, actor);
}

export async function removeInventoryFolderEntry(db: PGlite, inventoryItemId: string, entryId: string, actor: AuthenticatedUser) {
  await inventoryTransaction(db, async (connection) => {
    await assertInventoryFolder(connection, inventoryItemId, actor, true);
    const result = await connection.query("delete from inventory_folder_entries where id = $1 and inventory_item_id = $2 and business_id = $3 returning *", [entryId, inventoryItemId, actor.businessId]);
    if (!result.rows.length) throw new Error("No se encontro la carta de la carpeta.");
    await writeAudit(connection, actor, "inventory.folder.entry.remove", "inventory_item", inventoryItemId, result.rows[0], null);
  });
  return getInventoryFolderContents(db, inventoryItemId, actor);
}

export async function addInventoryFolder151Template(db: PGlite, inventoryItemId: string, actor: AuthenticatedUser) {
  await inventoryTransaction(db, async (connection) => {
    await assertInventoryFolder(connection, inventoryItemId, actor, true);
    const catalog = await connection.query<Record<string, unknown>>(`
      select pricecharting_id, product_name, card_number from pricecharting_cache_entries
      where language_group = 'english' and normalized_expansion in ('pokemon scarlet violet 151', 'scarlet violet 151', 'pokemon 151', '151')
        and pricecharting_id not like 'tcgcsv-%'
    `);
    const entries = masterSet151Contents().map((entry) => {
      const matches = catalog.rows.filter((card) => {
        const name = String(card.product_name);
        const tags = [...name.matchAll(/\[([^\]]+)\]/g)].map((match) => match[1].toLowerCase());
        const number = String(card.card_number).split("/")[0].replace(/^0+/, "");
        if (entry.number) {
          if (number !== entry.number) return false;
          return entry.finish === "reverse holo"
            ? tags.length === 1 && /^(reverse|reverse holo|reverse holofoil)$/.test(tags[0])
            : tags.every((tag) => /^(holo|holofoil|normal)$/.test(tag));
        }
        const energyName = name.replace(/\[[^\]]+\]/g, "").replace(/^basic\s+/i, "").trim().toLowerCase();
        return energyName === entry.name.toLowerCase() && tags.length === 1 && /^(holo|cosmos holo|cosmo holo)$/.test(tags[0]);
      });
      return { ...entry, id: crypto.randomUUID(), priceChartingId: matches.length === 1 ? String(matches[0].pricecharting_id) : null };
    });
    await connection.query(`
      insert into inventory_folder_entries (id, business_id, inventory_item_id, entry_key, pricecharting_id, name, expansion, card_number, finish, quantity)
      select source.id::uuid, $1::uuid, $2::uuid, source."entryKey", source."priceChartingId", source.name, source.expansion, source.number, source.finish, 1
      from jsonb_to_recordset($3::jsonb) as source(id text, "entryKey" text, "priceChartingId" text, name text, expansion text, number text, finish text)
      where not exists (select 1 from inventory_folder_entries fe where fe.inventory_item_id = $2 and fe.pricecharting_id = source."priceChartingId")
      on conflict (inventory_item_id, entry_key) do update
        set pricecharting_id = coalesce(inventory_folder_entries.pricecharting_id, excluded.pricecharting_id)
    `, [actor.businessId, inventoryItemId, JSON.stringify(entries)]);
    await writeAudit(connection, actor, "inventory.folder.template.151", "inventory_item", inventoryItemId, null, { template: "151", entries: entries.length });
  });
  return getInventoryFolderContents(db, inventoryItemId, actor);
}

export async function listProducts(db: PGlite) {
  const stock = await listStock(db);
  const products = new Map<string, DbStockRow["product"]>();
  const variants = new Map<string, DbStockRow["variant"]>();
  for (const item of stock.items) {
    products.set(item.product.id, item.product);
    variants.set(item.variant.id, item.variant);
  }
  return { products: [...products.values()], variants: [...variants.values()] };
}

export async function listMovements(db: PGlite, businessId = demoBusinessId): Promise<{ movements: DbMovementRow[] }> {
  const result = await db.query<Record<string, unknown>>(`
    select
      m.id,
      m.business_id,
      m.inventory_item_id,
      m.movement_type,
      m.quantity_delta,
      m.unit_cost_usd,
      m.note,
      m.created_at,
      ii.sku,
      p.name as item_name
    from inventory_movements m
    join inventory_items ii on ii.id = m.inventory_item_id
    join card_products p on p.id = ii.product_id
    where m.business_id = $1
    order by m.created_at desc
    limit 100
  `, [businessId]);

  return {
    movements: result.rows.map((row) => ({
      id: String(row.id),
      businessId: String(row.business_id),
      inventoryItemId: String(row.inventory_item_id),
      type: String(row.movement_type),
      quantityDelta: Number(row.quantity_delta),
      unitCostUsd: optionalNumber(row.unit_cost_usd),
      note: String(row.note || ""),
      createdAt: String(row.created_at),
      itemName: String(row.item_name || ""),
      sku: String(row.sku || "")
    }))
  };
}

export async function listImports(db: PGlite, businessId = demoBusinessId): Promise<{ imports: DbImportRunRow[] }> {
  const result = await db.query<Record<string, unknown>>(`
    select id, business_id, source, status, file_name, total_rows, review_rows, applied_rows, created_at, note
    from import_runs
    where business_id = $1
    order by created_at desc
  `, [businessId]);
  return {
    imports: result.rows.map((row) => ({
      id: String(row.id),
      businessId: String(row.business_id),
      source: String(row.source),
      status: String(row.status),
      fileName: String(row.file_name),
      totalRows: Number(row.total_rows),
      reviewRows: Number(row.review_rows),
      appliedRows: Number(row.applied_rows),
      createdAt: String(row.created_at),
      note: String(row.note || "")
    }))
  };
}

export async function listImportRows(db: PGlite): Promise<{ rows: DbImportReviewRow[] }> {
  const result = await db.query<Record<string, unknown>>(`
    select id, import_run_id, row_number, status, raw_payload, review_reason, matched_inventory_item_id
    from import_rows
    where business_id = $1
    order by import_run_id, row_number
  `, [demoBusinessId]);
  return {
    rows: result.rows.map((row) => ({
      id: String(row.id),
      importId: String(row.import_run_id),
      rowNumber: Number(row.row_number),
      status: String(row.status),
      rawPayload: parseJsonObject(row.raw_payload),
      reviewReason: String(row.review_reason || ""),
      matchedInventoryItemId: row.matched_inventory_item_id ? String(row.matched_inventory_item_id) : undefined
    }))
  };
}

export async function listMobileIntakePage(db: PGlite, actor: AuthenticatedUser, input: Record<string, unknown> = {}): Promise<MobileIntakePage> {
  requireMobileIntakeAdmin(actor);
  const query = normalizeMobileIntakeQuery(input);
  const result = await db.query<{
    as_of: string; total: number; matched_total: number; pending: number; reviewed: number; today: number;
    entries: Array<Record<string, unknown>>;
  }>(`
    with boundary as (select coalesce(nullif($2::text, '')::timestamptz, statement_timestamp()) as as_of),
    scoped as (select * from mobile_inventory_entries where business_id=$1),
    filtered as (
      select mie.* from scoped mie cross join boundary b
      where mie.created_at<=b.as_of and ($3::text='all' or mie.status=$3)
        and ($4::text='' or position(lower($4) in lower(concat_ws(' ', mie.name, mie.expansion, mie.card_number, mie.sku, mie.helper_name, mie.intake_batch, mie.notes)))>0)
    ), page as (
      select * from filtered
      where ($5::text='' or (created_at,id)<(nullif($5, '')::timestamptz,$6::uuid))
      order by created_at desc,id desc limit $7
    )
    select b.as_of::text,
      (select count(*)::integer from scoped) as total,
      (select count(*)::integer from filtered) as matched_total,
      (select count(*)::integer from scoped where status='pending' and applied_at is null) as pending,
      (select count(*)::integer from scoped where status='reviewed') as reviewed,
      (select count(*)::integer from scoped where created_at >= (date_trunc('day', statement_timestamp() at time zone 'America/Argentina/Buenos_Aires') at time zone 'America/Argentina/Buenos_Aires')) as today,
      coalesce((select jsonb_agg(to_jsonb(page) || jsonb_build_object('created_at',page.created_at::text,'reviewed_by_name',u.display_name) order by page.created_at desc,page.id desc)
        from page left join app_users u on u.id=page.reviewed_by and u.business_id=page.business_id), '[]'::jsonb) as entries
    from boundary b
  `, [actor.businessId, query.asOf, query.status, query.query, query.cursor?.at || "", query.cursor?.id || null, query.limit + 1]);
  const row = result.rows[0];
  const entries = row.entries.slice(0, query.limit).map(toMobileInventoryEntry);
  const last = entries[entries.length - 1];
  return {
    entries, total: Number(row.total), matchedTotal: Number(row.matched_total),
    summary: { pending: Number(row.pending), reviewed: Number(row.reviewed), today: Number(row.today) },
    limit: query.limit, asOf: row.as_of,
    nextCursor: row.entries.length > query.limit && last ? JSON.stringify({ at: last.createdAt, id: last.id }) : null
  };
}

function requireMobileIntakeAdmin(actor: AuthenticatedUser) {
  if (!actor.roles?.includes("admin")) throw Object.assign(new Error("Se requiere rol administrador."), { statusCode: 403 });
}

export async function getMobilePendingMatch(db: PGlite, actor: AuthenticatedUser, key: string): Promise<{ count: number; units: number }> {
  requireMobileIntakeAdmin(actor);
  if (!key || key.length > 1000) throw Object.assign(new Error("Identidad de captura invalida."), { statusCode: 400 });
  // Same identity priority and normalization as mobileCaptureKey; no page-local duplicate counts.
  const result = await db.query<{ count: number; units: number }>(`
    select count(*)::integer as count, coalesce(sum(quantity_on_hand),0)::integer as units
    from mobile_inventory_entries
    where business_id=$1 and status='pending' and applied_at is null and
      (case when inventory_item_id is not null then 'stock:' || inventory_item_id::text
        when coalesce(pricecharting_id,'')<>'' then 'pc:' || pricecharting_id
        else trim(regexp_replace(replace(replace(lower(regexp_replace(normalize(concat_ws(' ',name,expansion,card_number),NFD), U&'[\\0300-\\036f]', '', 'g')),chr(39),''),chr(8217),''),'[^a-z0-9]+',' ','g')) end)=$2
  `, [actor.businessId, key]);
  return { count: Number(result.rows[0].count), units: Number(result.rows[0].units) };
}

export async function listPendingMobileInventoryEntries(db: PGlite, actor: AuthenticatedUser, ids?: string[]): Promise<{ entries: MobileInventoryEntry[] }> {
  requireMobileIntakeAdmin(actor);
  if (ids?.some(id => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) {
    throw Object.assign(new Error("Seleccion de capturas invalida."), { statusCode: 400 });
  }
  const result = await db.query<Record<string, unknown>>(`
    select mie.*,u.display_name as reviewed_by_name from mobile_inventory_entries mie
    left join app_users u on u.id=mie.reviewed_by and u.business_id=mie.business_id
    where mie.business_id=$1 and mie.status='pending' and mie.applied_at is null
      and ($2::uuid[] is null or mie.id=any($2::uuid[]))
    order by mie.created_at desc,mie.id desc
  `, [actor.businessId, ids ?? null]);
  return { entries: result.rows.map(toMobileInventoryEntry) };
}

export async function listMobileInventoryEntries(db: PGlite, businessId = demoBusinessId, status = "pending", limit = 500): Promise<{ entries: MobileInventoryEntry[] }> {
  const params: unknown[] = [businessId];
  const where = ["mie.business_id = $1"];
  if (status !== "all") {
    params.push(status);
    where.push(`mie.status = $${params.length}`);
  }
  const safeLimit = Math.max(1, Math.min(20000, Math.floor(Number(limit || 500))));
  params.push(safeLimit);
  const limitParam = `$${params.length}`;
  const result = await db.query<Record<string, unknown>>(`
    select mie.*, u.display_name as reviewed_by_name
    from mobile_inventory_entries mie
    left join app_users u on u.id = mie.reviewed_by
    where ${where.join(" and ")}
    order by mie.created_at desc
    limit ${limitParam}
  `, params);
  return { entries: result.rows.map(toMobileInventoryEntry) };
}

export async function createMobileInventoryEntry(db: PGlite, input: MobileInventoryInput, actor: AuthenticatedUser): Promise<MobileInventoryEntry> {
  const quantity = Math.max(1, Math.floor(Number(input.quantityOnHand || 1)));
  const name = String(input.name || "").trim();
  const inventoryItemId = String(input.inventoryItemId || "").trim();
  const priceChartingId = String(input.priceChartingId || "").trim();
  if (!name && !inventoryItemId && !priceChartingId) throw new Error("Busca o identifica una carta antes de guardarla.");
  if (inventoryItemId && !(await getInventoryItem(db, inventoryItemId, actor.businessId))) throw new Error("La carta elegida ya no existe en inventario.");
  const id = crypto.randomUUID();
  const matchType = input.matchType === "inventory" || input.matchType === "card_index" ? input.matchType : "manual";
  await db.query(`
    insert into mobile_inventory_entries (
      id, business_id, helper_name, source, match_type, inventory_item_id, pricecharting_id,
      sku, name, expansion, card_number, language, condition, finish, grading_company,
      grade, location, intake_batch, quantity_on_hand, price_ars, price_usd, image_url, notes
    ) values (
      $1, $2, $3, 'mobile', $4, $5, $6,
      $7, $8, $9, $10, $11, $12, $13, $14,
      $15, $16, $17, $18, $19, $20, $21, $22
    )
  `, [
    id,
    actor.businessId,
    String(input.helperName || "").trim().slice(0, 80),
    matchType,
    inventoryItemId || null,
    priceChartingId,
    String(input.sku || "").trim(),
    name,
    String(input.expansion || "").trim(),
    String(input.number || "").trim(),
    String(input.language || "EN").trim().toUpperCase().slice(0, 12),
    String(input.condition || "NM").trim().toUpperCase().slice(0, 24),
    String(input.finish || "normal").trim() || "normal",
    String(input.gradingCompany || "").trim().toUpperCase().slice(0, 24),
    String(input.grade || "").trim().slice(0, 24),
    String(input.location || "").trim().slice(0, 120),
    String(input.intakeBatch || "").trim().slice(0, 160),
    quantity,
    Math.max(0, Number(input.priceArs || 0)),
    input.priceUsd === null || input.priceUsd === undefined ? null : Math.max(0, Number(input.priceUsd || 0)),
    String(input.imageUrl || "").trim(),
    String(input.notes || "").trim().slice(0, 1000)
  ]);
  const saved = await db.query<Record<string, unknown>>("select * from mobile_inventory_entries where id = $1", [id]);
  await writeAudit(db, actor, "mobile_inventory.create", "mobile_inventory_entry", id, null, input);
  return toMobileInventoryEntry(saved.rows[0]);
}

export async function updateMobileInventoryEntryStatus(db: PGlite, id: string, status: "pending" | "reviewed" | "rejected", actor: AuthenticatedUser): Promise<MobileInventoryEntry> {
  const result = await db.query<Record<string, unknown>>(`
    update mobile_inventory_entries
    set status = $3,
      reviewed_at = case when $3 = 'pending' then null else now() end,
      reviewed_by = case when $3 = 'pending' then null else $2::uuid end,
      updated_at = now()
    where id = $1 and business_id = $4
    returning *
  `, [id, actor.id, status, actor.businessId]);
  if (!result.rows[0]) throw new Error("Entrada movil no encontrada.");
  await writeAudit(db, actor, "mobile_inventory.status", "mobile_inventory_entry", id, null, { status });
  return toMobileInventoryEntry(result.rows[0]);
}

export async function deleteMobileInventoryEntry(db: PGlite, id: string, actor: AuthenticatedUser): Promise<{ deleted: boolean; entry?: MobileInventoryEntry }> {
  const result = await db.query<Record<string, unknown>>(`
    delete from mobile_inventory_entries
    where id = $1 and business_id = $2
    returning *
  `, [id, actor.businessId]);
  if (!result.rows[0]) return { deleted: false };
  const entry = toMobileInventoryEntry(result.rows[0]);
  await writeAudit(db, actor, "mobile_inventory.delete", "mobile_inventory_entry", id, entry, null);
  return { deleted: true, entry };
}

export async function listReservations(db: PGlite): Promise<{ reservations: DbReservationRow[] }> {
  const result = await db.query<Record<string, unknown>>(`
    select id, inventory_item_id, quantity, status, channel, external_cart_id, expires_at, created_at
    from reservations
    where business_id = $1
    order by created_at desc
  `, [demoBusinessId]);
  return {
    reservations: result.rows.map((row) => ({
      id: String(row.id),
      inventoryItemId: String(row.inventory_item_id),
      quantity: Number(row.quantity),
      status: String(row.status),
      channel: String(row.channel),
      externalCartId: row.external_cart_id ? String(row.external_cart_id) : undefined,
      expiresAt: row.expires_at ? String(row.expires_at) : undefined,
      createdAt: String(row.created_at)
    }))
  };
}

// PGlite serializes callback transactions. Pass the transaction connection to every
// nested operation so stock and its intake receipt commit or roll back together.
const inventoryTransactions = new WeakSet<object>();
export async function inventoryTransaction<T>(db: PGlite, work: (connection: PGlite) => Promise<T>): Promise<T> {
  if (inventoryTransactions.has(db)) return work(db);
  return db.transaction(async (tx) => {
    const connection = tx as unknown as PGlite;
    inventoryTransactions.add(connection);
    try { return await work(connection); }
    finally { inventoryTransactions.delete(connection); }
  });
}

type InventoryWriteOptions = { preserveExistingPrice?: boolean };
export async function addInventoryStock(db: PGlite, input: UpsertInventoryInput, actor: AuthenticatedUser, options: InventoryWriteOptions = {}): Promise<DbStockRow> {
  return inventoryTransaction(db, async (connection) => {
    if (!Number.isInteger(input.quantityOnHand) || input.quantityOnHand <= 0) throw new Error("Indica una cantidad mayor a cero.");
    if (input.itemKind === "folder") {
      return upsertInventoryItem(connection, { ...input, sku: `FOLDER-${crypto.randomUUID()}`, productId: undefined, variantId: undefined }, actor);
    }
    const stock = await listStockForBusiness(connection, actor.businessId);
    const canManageAll = !actor.roles || actor.roles.includes("admin");
    const ownerUserId = canManageAll ? input.ownerUserId?.trim() || "" : actor.id;
    const same = (a: unknown, b: unknown) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
    const identityMatches = (item: DbStockRow) =>
      item.itemKind !== "folder" &&
      same(item.product.name, input.name) && same(item.product.expansion, input.expansion) && same(item.product.number, input.number)
      && same(item.variant.language, input.language) && same(item.variant.condition, input.gradingCompany || input.grade ? "GRADED" : input.condition)
      && same(item.variant.finish, input.finish) && same(item.variant.gradingCompany, input.gradingCompany)
      && same(item.variant.grade, input.grade) && same(item.variant.gradingCert, input.gradingCert)
      && (!input.location || same(item.location, input.location));
    const existing = stock.items.find((item) => identityMatches(item) && item.ownerUserId === ownerUserId);
    const template = existing || stock.items.find(identityMatches);
    const existingNotes = existing ? await connection.query<{ notes: string; image_url: string | null }>("select notes, image_url from card_products where id = $1 and business_id = $2", [existing.product.id, actor.businessId]) : null;
    return upsertInventoryItem(connection, {
      ...input,
      ownerUserId,
      productId: existing ? undefined : template?.product.id,
      variantId: existing ? undefined : template?.variant.id,
      sku: existing?.sku || `INTAKE-${crypto.randomUUID()}`,
      cardTypeOverride: existing && !input.cardTypeOverride ? undefined : input.cardTypeOverride,
      quantityOnHand: (existing?.quantityOnHand || 0) + input.quantityOnHand,
      quantityReserved: existing?.quantityReserved || 0,
      location: input.location || existing?.location,
      intakeBatch: input.intakeBatch || existing?.intakeBatch,
      tags: input.tags || existing?.tags,
      imageUrl: input.imageUrl === undefined ? existingNotes?.rows[0]?.image_url ?? undefined : input.imageUrl,
      notes: input.notes || existingNotes?.rows[0]?.notes || "",
      inventoryStatus: existing?.inventoryStatus || input.inventoryStatus,
      stockMovementReferenceType: "intake",
      stockMovementNote: "Ingreso rapido de stock"
    }, actor, { preserveExistingPrice: Boolean(existing) && options.preserveExistingPrice });
  });
}

export async function upsertInventoryItem(
  db: PGlite,
  input: UpsertInventoryInput,
  actor: AuthenticatedUser,
  options: InventoryWriteOptions = {}
): Promise<DbStockRow> {
  if (!inventoryTransactions.has(db)) return inventoryTransaction(db, (connection) => upsertInventoryItem(connection, input, actor, options));
  validateInventoryInput(input);
  const sku = input.sku?.trim() || (input.itemKind === "folder" ? `FOLDER-${crypto.randomUUID()}` : buildSku(input));
  const before = await findStockBySku(db, actor.businessId, sku);
  const canManageAll = !actor.roles || actor.roles.includes("admin");
  const itemKind = before?.itemKind === "folder" || input.itemKind === "folder" ? "folder" : "standard";
  if (itemKind === "folder" && (input.quantityOnHand > 1 || input.productId || input.variantId)) throw new Error("Cada carpeta es un item unico con una sola unidad.");
  if (!canManageAll && before && before.ownerUserId !== actor.id) throw new Error("No podes modificar stock de otro propietario.");
  const ownerUserId = canManageAll ? input.ownerUserId?.trim() || "" : actor.id;
  if (ownerUserId) {
    const owner = await db.query(`
      select 1 from app_users u
      join user_roles ur on ur.user_id = u.id
      join roles r on r.id = ur.role_id
      where u.id = $1 and u.business_id = $2 and u.active = true and r.name = 'stock_owner'
      limit 1
    `, [ownerUserId, actor.businessId]);
    if (!owner.rows[0]) throw new Error("El propietario de stock no existe o no esta activo.");
  }
  const productId = before?.product.id || input.productId || crypto.randomUUID();
  const variantId = before?.variant.id || input.variantId || crypto.randomUUID();
  const itemId = before?.id || crypto.randomUUID();
  const gradingCompany = input.gradingCompany?.trim().toUpperCase() || null;
  const grade = input.grade?.trim().toUpperCase() || null;
  const gradingCert = input.gradingCert?.trim() || null;
  const isGraded = Boolean(gradingCompany || grade);
  const condition = isGraded ? "GRADED" : input.condition.trim();
  // The team writes the finish in the card name ("Absol [Reverse Holo]"); that tag wins over the finish field.
  const finish = finishFromName(input.name) || input.finish.trim();
  const intakeBatch = input.intakeBatch?.trim() || "";
  const inventoryStatus = normalizeInventoryStatus(input.inventoryStatus);
  const tags = input.tags === undefined ? before?.tags || "" : normalizeInventoryTags(input.tags);
  const quantityDelta = input.quantityOnHand - (before?.quantityOnHand || 0);
  const salePriceArs = itemKind === "folder" && !input.priceArs ? 0 : normalizeSalePriceArs(input.priceArs || 0);

  {
    if (before) {
      await db.query(`
        update card_products
        set name = $1, expansion = $2, card_number = $3, image_url = $4, notes = $5, updated_at = now()
        where id = $6 and business_id = $7
      `, [input.name.trim(), input.expansion.trim(), input.number || null, input.imageUrl || null, input.notes || "", productId, actor.businessId]);
      await db.query(`
        update card_variants
        set language = $1, condition = $2, finish = $3, grading_company = $4, grade = $5, grading_cert = $6
        where id = $7 and business_id = $8
      `, [input.language.trim(), condition, finish, gradingCompany, grade, gradingCert, variantId, actor.businessId]);
      await db.query(`
        update inventory_items
        set sku = $1, location = $2, intake_batch = $3, inventory_status = $4, tags = $5, quantity_on_hand = $6, quantity_reserved = $7, owner_user_id = $8, active = true, updated_at = now()
        where id = $9 and business_id = $10
      `, [sku, input.location || "", intakeBatch, inventoryStatus, tags, input.quantityOnHand, input.quantityReserved || 0, ownerUserId || null, itemId, actor.businessId]);
    } else {
      if (!input.productId) await db.query(`
        insert into card_products (id, business_id, name, expansion, card_number, image_url, notes)
        values ($1, $2, $3, $4, $5, $6, $7)
      `, [productId, actor.businessId, input.name.trim(), input.expansion.trim(), input.number || null, input.imageUrl || null, input.notes || ""]);
      if (!input.variantId) await db.query(`
        insert into card_variants (id, business_id, product_id, language, condition, finish, grading_company, grade, grading_cert)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `, [variantId, actor.businessId, productId, input.language.trim(), condition, finish, gradingCompany, grade, gradingCert]);
      await db.query(`
        insert into inventory_items (id, business_id, owner_user_id, sku, product_id, variant_id, location, intake_batch, inventory_status, tags, quantity_on_hand, quantity_reserved, active)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, true)
      `, [itemId, actor.businessId, ownerUserId || null, sku, productId, variantId, input.location || "", intakeBatch, inventoryStatus, tags, input.quantityOnHand, input.quantityReserved || 0]);
    }

    if (quantityDelta !== 0) {
      const stockMovementReferenceType = input.stockMovementReferenceType?.trim() || "admin";
      const stockMovementNote = input.stockMovementNote?.trim()
        || (before ? "Ajuste desde edicion manual de inventario" : "Carga manual inicial de inventario");
      await db.query(`
        insert into inventory_movements (
          id, business_id, inventory_item_id, movement_type, quantity_delta,
          reference_type, reference_id, idempotency_key, note, created_by
        )
        values ($1, $2, $3, 'manual_adjustment', $4, $5, $6, $7, $8, $9)
      `, [
        crypto.randomUUID(),
        actor.businessId,
        itemId,
        quantityDelta,
        stockMovementReferenceType,
        itemId,
        `movement-manual-upsert-${itemId}-${crypto.randomUUID()}`,
        stockMovementNote,
        actor.id
      ]);
    }

    if (input.purchaseCost !== undefined) {
      await db.query("update inventory_items set purchase_cost = $1, purchase_currency = $2 where id = $3 and business_id = $4", [input.purchaseCost, input.purchaseCurrency || "ARS", itemId, actor.businessId]);
    }
    await db.query("update inventory_items set item_kind = $1 where id = $2 and business_id = $3", [itemKind, itemId, actor.businessId]);
    if (input.cardTypeOverride !== undefined) {
      await db.query('update inventory_items set card_type_override = $1 where id = $2 and business_id = $3', [input.cardTypeOverride || null, itemId, actor.businessId]);
    }
    if (!before || !options.preserveExistingPrice) await db.query(`
      insert into current_prices (inventory_item_id, business_id, price_ars, price_usd, manual_override)
      values ($1, $2, $3, $4, true)
      on conflict (inventory_item_id) do update
        set price_ars = excluded.price_ars,
            price_usd = excluded.price_usd,
            manual_override = true,
            updated_at = now()
    `, [itemId, actor.businessId, salePriceArs, input.priceUsd ?? null]);

    await upsertExternalIdentifier(db, actor.businessId, productId, variantId, "pricecharting", input.priceChartingId || input.priceChartingUrl || "", input.priceChartingUrl || undefined);
    await upsertExternalIdentifier(db, actor.businessId, productId, variantId, "monprice", input.monPriceId || "", undefined);

    await writeAudit(db, actor, before ? "inventory.update" : "inventory.create", "inventory_item", itemId, before, { ...input, sku });
  }

  const created = await getInventoryItem(db, itemId, actor.businessId);
  if (!created) throw new Error("No se pudo leer el item guardado");
  return created;
}

export async function setInventoryPurchaseCosts(db: PGlite, input: { percentOfSale?: number; onlyMissing?: boolean; rows?: Array<{ inventoryItemId?: string; sku?: string; purchaseCost: number; purchaseCurrency?: string }> }, actor: AuthenticatedUser): Promise<{ updated: number; skipped: number }> {
  const canManageAll = !actor.roles || actor.roles.includes("admin");
  if (!canManageAll) throw new Error("Solo un admin puede cargar costos masivos.");
  const rows = (input.rows || []).map((row) => ({
    inventoryItemId: String(row.inventoryItemId || "").trim(),
    sku: String(row.sku || "").trim(),
    purchaseCost: Number(row.purchaseCost),
    purchaseCurrency: String(row.purchaseCurrency || "ARS").trim().toUpperCase() === "USD" ? "USD" : "ARS"
  }));
  if (rows.length) {
    let updated = 0;
    let skipped = 0;
    await inventoryTransaction(db, async (connection) => {
      for (const row of rows) {
        if (!Number.isFinite(row.purchaseCost) || row.purchaseCost < 0) throw new Error("El costo de compra no es valido");
        if (!row.inventoryItemId && !row.sku) { skipped += 1; continue; }
        const result = await connection.query<{ id: string }>(`
          update inventory_items
          set purchase_cost = $1, purchase_currency = $2, updated_at = now()
          where business_id = $3
            and ($4 = '' or id::text = $4)
            and ($5 = '' or lower(sku) = lower($5))
          returning id
        `, [row.purchaseCost, row.purchaseCurrency, actor.businessId, row.inventoryItemId, row.sku]);
        if (result.rows[0]) updated += 1;
        else skipped += 1;
      }
      await writeAudit(connection, actor, "inventory.costs.import", "inventory_item", actor.businessId, null, { updated, skipped, rows: rows.length });
    });
    return { updated, skipped };
  }
  const percent = Number(input.percentOfSale);
  if (!Number.isFinite(percent) || percent <= 0 || percent > 100) throw new Error("El porcentaje tiene que estar entre 1 y 100");
  const onlyMissing = input.onlyMissing !== false;
  const result = await db.query<{ id: string }>(`
    update inventory_items ii
    set purchase_cost = round(cp.price_ars * $1 / 100.0, 2),
        purchase_currency = 'ARS',
        updated_at = now()
    from current_prices cp
    where cp.inventory_item_id = ii.id
      and ii.business_id = $2
      and ii.quantity_on_hand > 0
      and coalesce(cp.price_ars, 0) > 0
      and ($3::boolean = false or ii.purchase_cost is null)
    returning ii.id
  `, [percent, actor.businessId, onlyMissing]);
  await writeAudit(db, actor, "inventory.costs.percent", "inventory_item", actor.businessId, null, { percent, onlyMissing, updated: result.rows.length });
  return { updated: result.rows.length, skipped: 0 };
}

export async function getStoreAdminPrice(db: PGlite, inventoryItemId: string, actor: AuthenticatedUser) {
  if (!actor.roles?.includes("admin")) throw Object.assign(new Error("Se requiere una cuenta admin."), { statusCode: 403 });
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(inventoryItemId)) throw Object.assign(new Error("Articulo invalido."), { statusCode: 400 });
  const result = await db.query<{ id: string; name: string; price_ars: string; price_usd: string | null }>(`
    select ii.id, p.name, cp.price_ars, cp.price_usd from inventory_items ii
    join businesses b on b.id=ii.business_id and b.slug='ultimoturno'
    join card_products p on p.id=ii.product_id and p.business_id=ii.business_id
    join current_prices cp on cp.inventory_item_id=ii.id and cp.business_id=ii.business_id
    where ii.id=$1 and ii.business_id=$2 and ii.active=true and ii.storefront_published=true and ii.inventory_status='available'
  `, [inventoryItemId, actor.businessId]);
  const row=result.rows[0];
  if (!row) throw Object.assign(new Error("El articulo ya no esta publicado o no pertenece a esta tienda."), { statusCode: 404 });
  return { id: row.id, name: row.name, priceArs: Number(row.price_ars || 0), priceUsd: row.price_usd===null?null:Number(row.price_usd) };
}

export async function updateStoreAdminPrice(db: PGlite, inventoryItemId: string, input: { priceArs: number; expectedPriceArs: number }, actor: AuthenticatedUser, blueRateSell: number) {
  if (!actor.roles?.includes("admin")) throw Object.assign(new Error("Se requiere una cuenta admin."), { statusCode: 403 });
  if (!input || typeof input.priceArs!=="number" || !Number.isFinite(input.priceArs) || input.priceArs<800 || input.priceArs>9999999900 || typeof input.expectedPriceArs!=="number" || !Number.isFinite(input.expectedPriceArs) || input.expectedPriceArs<0) throw Object.assign(new Error("Precio de venta invalido."), { statusCode: 400 });
  if (!Number.isFinite(blueRateSell) || blueRateSell<=0) throw Object.assign(new Error("Cotizacion no disponible."), { statusCode: 503 });
  const priceArs=normalizeSalePriceArs(input.priceArs), priceUsd=Math.round(priceArs/blueRateSell*100)/100;
  if (priceUsd>9999999999.99) throw Object.assign(new Error("Cotizacion no disponible."), { statusCode: 503 });
  return inventoryTransaction(db, async connection=>{
    // Mismo orden de locks que checkout: stock y precio, sin reenviar cantidades.
    await getStoreAdminPrice(connection,inventoryItemId,actor);
    await connection.query("select ii.id from inventory_items ii join current_prices cp on cp.inventory_item_id=ii.id and cp.business_id=ii.business_id where ii.id=$1 and ii.business_id=$2 for update of ii,cp",[inventoryItemId,actor.businessId]);
    const current=await getStoreAdminPrice(connection,inventoryItemId,actor);
    if (current.priceArs===priceArs) return current;
    if (Math.round(current.priceArs*100)!==Math.round(input.expectedPriceArs*100)) throw Object.assign(new Error("Otro admin cambio este precio. Recargalo antes de guardar."), { statusCode: 409 });
    await connection.query("update current_prices set price_ars=$1,price_usd=$2,manual_override=true,updated_at=now() where inventory_item_id=$3 and business_id=$4",[priceArs,priceUsd,inventoryItemId,actor.businessId]);
    await connection.query("update stock_read_snapshots set refreshed_at='1970-01-01'::timestamptz, refresh_started_at=null where business_id=$1",[actor.businessId]);
    await writeAudit(connection,actor,"inventory.store_price.update","inventory_item",inventoryItemId,current,{priceArs,priceUsd});
    return {...current,priceArs,priceUsd};
  });
}

export async function updateInventoryItemTags(
  db: PGlite,
  inventoryItemId: string,
  tags: string,
  actor: AuthenticatedUser
): Promise<DbStockRow> {
  const before = await getInventoryItem(db, inventoryItemId, actor.businessId);
  if (!before) throw new Error("No se encontro el item de inventario");
  const normalizedTags = normalizeInventoryTags(tags);
  await inventoryTransaction(db, async (db) => {
    await db.query(`
      update inventory_items
      set tags = $1, updated_at = now()
      where id = $2 and business_id = $3
    `, [normalizedTags, inventoryItemId, actor.businessId]);
    await writeAudit(db, actor, "inventory.tags.update", "inventory_item", inventoryItemId, { tags: before.tags }, { tags: normalizedTags });
  });
  const updated = await getInventoryItem(db, inventoryItemId, actor.businessId);
  if (!updated) throw new Error("No se pudo leer el item actualizado");
  return updated;
}

export async function linkInventoryItemPriceCharting(
  db: PGlite,
  inventoryItemId: string,
  priceChartingId: string,
  actor: AuthenticatedUser
): Promise<DbStockRow> {
  if (!inventoryTransactions.has(db)) return inventoryTransaction(db, connection => linkInventoryItemPriceCharting(connection, inventoryItemId, priceChartingId, actor));
  const cleanId = priceChartingId.trim();
  const product = (await db.query<{product_id:string}>("select product_id from inventory_items where id=$1 and business_id=$2", [inventoryItemId,actor.businessId])).rows[0];
  if (!product) throw new Error("No se encontro el item de inventario");
  await db.query("select id from card_products where id=$1 and business_id=$2 for update", [product.product_id,actor.businessId]);
  const before = await getInventoryItem(db, inventoryItemId, actor.businessId);
  if (!before) throw new Error("No se encontro el item de inventario");
  const entry = await getPriceChartingCacheEntry(db, cleanId);
  if (!entry) throw new Error(`PriceCharting ID ${cleanId} no existe en el cache local`);
  // Assigning replaces this product's previous PriceCharting link; other products keep theirs.
  await db.query(`
    delete from external_identifiers ei
    using external_sources es
    where es.id = ei.source_id and es.name = 'pricecharting'
      and ei.business_id = $1 and ei.product_id = $2 and ei.external_id <> $3
  `, [actor.businessId, before.product.id, cleanId]);
  await upsertExternalIdentifier(db, actor.businessId, before.product.id, before.variant.id, "pricecharting", cleanId, entry.canonicalUrl || undefined);
  await writeAudit(db, actor, "inventory.pricecharting.link", "inventory_item", inventoryItemId, { priceChartingId: before.priceReferences.priceCharting.priceChartingId }, { priceChartingId: cleanId });
  const updated = await getInventoryItem(db, inventoryItemId, actor.businessId);
  if (!updated) throw new Error("No se pudo leer el item actualizado");
  return updated;
}

async function upsertExternalIdentifier(
  db: PGlite,
  businessId: string,
  productId: string,
  variantId: string,
  sourceName: string,
  externalId: string,
  externalUrl?: string
): Promise<void> {
  const cleanExternalId = externalId.trim();
  if (!cleanExternalId) return;
  const source = await db.query<{ id: string }>("select id from external_sources where name = $1 limit 1", [sourceName]);
  const sourceId = source.rows[0]?.id || crypto.randomUUID();
  if (!source.rows[0]) {
    await db.query(`
      insert into external_sources (id, name, kind, base_url, active)
      values ($1, $2, $3, $4, true)
      on conflict (name) do nothing
    `, [sourceId, sourceName, sourceName === "pricecharting" ? "price_reference" : "scanner_import", sourceName === "pricecharting" ? "https://www.pricecharting.com" : ""]);
  }
  await db.query(`
    insert into external_identifiers (id, business_id, source_id, product_id, variant_id, external_id, external_url)
    values ($1, $2, $3, $4, $5, $6, $7)
    on conflict (business_id, source_id, external_id, product_id) do update set
      variant_id = excluded.variant_id,
      external_url = excluded.external_url
  `, [crypto.randomUUID(), businessId, sourceId, productId, variantId, cleanExternalId, externalUrl || null]);
}

export async function adjustInventoryQuantity(
  db: PGlite,
  input: InventoryAdjustmentInput,
  actor: AuthenticatedUser
): Promise<DbStockRow> {
  if (!inventoryTransactions.has(db)) return inventoryTransaction(db, (connection) => adjustInventoryQuantity(connection, input, actor));
  if (!Number.isInteger(input.quantityDelta) || input.quantityDelta === 0) throw new Error("El ajuste debe ser un numero entero distinto de cero");
  const before = await getInventoryItem(db, input.inventoryItemId, actor.businessId);
  if (!before) throw new Error("No se encontro el item de inventario");
  const nextQuantity = before.quantityOnHand + input.quantityDelta;
  if (before.itemKind === "folder" && nextQuantity > 1) throw new Error("Cada carpeta es un item unico con una sola unidad.");
  if (nextQuantity < before.quantityReserved) throw new Error("El ajuste dejaria menos stock que unidades reservadas");

  {
    await db.query(`
      update inventory_items
      set quantity_on_hand = $1, updated_at = now()
      where id = $2 and business_id = $3
    `, [nextQuantity, input.inventoryItemId, actor.businessId]);
    await db.query(`
      insert into inventory_movements (id, business_id, inventory_item_id, movement_type, quantity_delta, unit_cost_ars, unit_cost_usd, reference_type, idempotency_key, note, created_by)
      values ($1, $2, $3, 'manual_adjustment', $4, $5, $6, 'admin', $7, $8, $9)
    `, [crypto.randomUUID(), actor.businessId, input.inventoryItemId, input.quantityDelta, input.unitCostArs || null, input.unitCostUsd || null, crypto.randomUUID(), input.note.trim(), actor.id]);
    await writeAudit(db, actor, "inventory.adjust", "inventory_item", input.inventoryItemId, before, { quantityOnHand: nextQuantity, ...input });
  }

  const updated = await getInventoryItem(db, input.inventoryItemId, actor.businessId);
  if (!updated) throw new Error("No se pudo leer el item ajustado");
  return updated;
}

export async function resetInventoryStock(db: PGlite, actor: AuthenticatedUser): Promise<InventoryResetResult> {
  const rows = await db.query<Record<string, unknown>>(`
    select id, sku, quantity_on_hand, quantity_reserved
    from inventory_items
    where business_id = $1
      and active = true
      and (quantity_on_hand <> 0 or quantity_reserved <> 0)
  `, [actor.businessId]);
  const touchedSkus = rows.rows.length;
  const unitsCleared = rows.rows.reduce((sum, row) => sum + Number(row.quantity_on_hand || 0), 0);
  const reservationsCleared = rows.rows.reduce((sum, row) => sum + Number(row.quantity_reserved || 0), 0);
  if (!touchedSkus) return { touchedSkus, unitsCleared, reservationsCleared };

  const runId = crypto.randomUUID();
  await inventoryTransaction(db, async (db) => {
    for (const row of rows.rows) {
      const quantity = Number(row.quantity_on_hand || 0);
      if (!quantity) continue;
      await db.query(`
        insert into inventory_movements (
          id, business_id, inventory_item_id, movement_type, quantity_delta,
          reference_type, reference_id, idempotency_key, note, created_by
        )
        values ($1, $2, $3, 'manual_adjustment', $4, 'admin_reset', $5, $6, $7, $8)
      `, [
        crypto.randomUUID(),
        actor.businessId,
        String(row.id),
        -quantity,
        runId,
        `movement-inventory-reset-${runId}-${String(row.id)}`,
        `Reset de inventario a cero desde Admin${String(row.sku || "") ? ` (${String(row.sku)})` : ""}`,
        actor.id
      ]);
    }
    await db.query(`
      update inventory_items
      set quantity_on_hand = 0,
          quantity_reserved = 0,
          updated_at = now()
      where business_id = $1
        and active = true
        and (quantity_on_hand <> 0 or quantity_reserved <> 0)
    `, [actor.businessId]);
    await writeAudit(db, actor, "inventory.reset_stock", "inventory", runId, { touchedSkus, unitsCleared, reservationsCleared }, { touchedSkus, totalUnits: 0, reservedUnits: 0 });
  });
  return { touchedSkus, unitsCleared, reservationsCleared };
}

export async function listSales(db: PGlite, businessId = demoBusinessId, saleId?: string): Promise<{ sales: SaleRecord[] }> {
  const result = await db.query<Record<string, unknown>>(`
    select s.id, s.created_by, s.customer_name, s.sale_type, s.status, s.channel, s.total_ars, s.total_usd, s.amount_paid_ars, s.amount_paid_usd, s.payment_due_at, s.internal_note, s.message_sent_at,
      s.assigned_reseller_user_id, s.assigned_reseller_at, assigned_reseller.display_name as assigned_reseller_name,
      s.created_at, s.completed_at, w.receipt->>'reference' as web_reference, w.customer_email, w.customer_phone, w.fulfillment, w.address, w.expires_at as web_expires_at, w.expired_at as web_expired_at,
      si.id as sale_item_id, si.inventory_item_id, si.quantity,
      si.unit_price_ars, si.unit_price_usd, si.line_total_ars, si.line_total_usd, si.price_currency, si.packed_at, ii.sku, p.name,
      coalesce(
        nullif(p.image_url, ''),
        nullif(sale_pic.public_url, ''),
        nullif(sale_pic.source_image_url, ''),
        nullif(sale_index.image_url, ''),
        nullif(sale_index.tcgplayer_image_url, ''),
        nullif(sale_index.pricecharting_image_url, ''),
        ''
      ) as image_url,
      si.display_name, si.sku_snapshot,
      v.language, v.condition, v.finish, v.grading_company, v.grade, v.grading_cert
    from sales s
    left join store_orders w on w.sale_id=s.id and w.business_id=s.business_id
    left join sale_items si on si.sale_id = s.id
    left join inventory_items ii on ii.id = si.inventory_item_id
    left join card_products p on p.id = ii.product_id
    left join card_variants v on v.id = ii.variant_id
    left join app_users assigned_reseller on assigned_reseller.id = s.assigned_reseller_user_id
    left join pricecharting_image_cache sale_pic on sale_pic.pricecharting_id = substring(coalesce(si.sku_snapshot, '') from 8)
    left join card_index_entries sale_index on sale_index.pricecharting_id = substring(coalesce(si.sku_snapshot, '') from 8)
    where s.business_id = $1 and ($2::uuid is null or s.id = $2::uuid)
    order by s.created_at desc, si.id
  `, [businessId, saleId || null]);
  const records = new Map<string, SaleRecord>();
  for (const row of result.rows) {
    const id = String(row.id);
    const record = records.get(id) || {
      id,
      createdByUserId: String(row.created_by || ""),
      customerName: String(row.customer_name || ""),
      saleType: String(row.sale_type) as SaleRecord["saleType"],
      status: String(row.status) as SaleRecord["status"],
      channel: String(row.channel || ""),
      totalArs: Number(row.total_ars || 0),
      totalUsd: Number(row.total_usd || 0),
      amountPaidArs: Number(row.amount_paid_ars || 0),
      amountPaidUsd: Number(row.amount_paid_usd || 0),
      paymentDueAt: toIsoDate(row.payment_due_at),
      internalNote: String(row.internal_note || ""),
      webOrder: row.web_reference ? { reference: String(row.web_reference), email: String(row.customer_email), phone: String(row.customer_phone), fulfillment: String(row.fulfillment), address: String(row.address), expiresAt: row.web_expires_at instanceof Date ? row.web_expires_at.toISOString() : String(row.web_expires_at), expired: Boolean(row.web_expired_at) } : undefined,
      messageSentAt: row.message_sent_at ? String(row.message_sent_at) : undefined,
      createdAt: String(row.created_at),
      completedAt: row.completed_at ? String(row.completed_at) : undefined,
      assignedResellerUserId: row.assigned_reseller_user_id ? String(row.assigned_reseller_user_id) : undefined,
      assignedResellerName: row.assigned_reseller_name ? String(row.assigned_reseller_name) : undefined,
      assignedResellerAt: row.assigned_reseller_at ? String(row.assigned_reseller_at) : undefined,
      lines: []
    };
    if (row.quantity || row.display_name) {
      record.lines.push({
        inventoryItemId: row.inventory_item_id ? String(row.inventory_item_id) : "",
        saleItemId: String(row.sale_item_id || ""),
        quantity: Number(row.quantity),
        unitPriceArs: Number(row.unit_price_ars),
        unitPriceUsd: Number(row.unit_price_usd || 0),
        lineTotalArs: Number(row.line_total_ars),
        lineTotalUsd: Number(row.line_total_usd || 0),
        priceCurrency: String(row.price_currency || "ARS") as "ARS" | "USD" | "FREE",
        name: String(row.display_name || saleLineNameFromRow(row)),
        sku: String(row.sku || row.sku_snapshot || ""),
        imageUrl: String(row.image_url || ""),
        packed: Boolean(row.packed_at),
        packedAt: row.packed_at ? String(row.packed_at) : undefined
      });
    }
    records.set(id, record);
  }
  return { sales: [...records.values()] };
}

export async function listSalesForActor(db: PGlite, actor: AuthenticatedUser): Promise<{ sales: SaleRecord[] }> {
  const sales = await listSales(db, actor.businessId);
  if (!actor.roles?.includes("stock_owner") || actor.roles.includes("admin")) return sales;
  return { sales: sales.sales.filter((sale) => sale.createdByUserId === actor.id) };
}

function stockDisplayName(item: DbStockRow): string {
  const grading = [item.variant.gradingCompany, item.variant.grade].filter(Boolean).join(" ");
  const rawVariant = [item.variant.language, item.variant.condition === "GRADED" ? "" : item.variant.condition].filter(Boolean).join(" / ");
  const suffix = grading || rawVariant;
  return suffix ? `${item.product.name} - ${suffix}` : item.product.name;
}

function saleLineNameFromRow(row: Record<string, unknown>): string {
  const name = String(row.name || "");
  const grading = [row.grading_company, row.grade].filter(Boolean).map(String).join(" ");
  const rawVariant = [row.language, row.condition === "GRADED" ? "" : row.condition].filter(Boolean).map(String).join(" / ");
  const suffix = grading || rawVariant;
  return suffix ? `${name} - ${suffix}` : name;
}

export async function createSale(db: PGlite, input: CreateSaleInput, actor: AuthenticatedUser): Promise<SaleRecord> {
  const lines = normalizeCommerceLines(input.lines);
  if (!lines.length) throw new Error("Agrega al menos una carta al carrito");
  const saleId = crypto.randomUUID();
  const status = input.saleType === "reservation" ? "pending" : "paid";
  const paymentDueAt = input.saleType === "reservation" ? resolvePaymentDueAt(input.paymentDueAt) : "";
  let totalArs = 0;
  const stockById = new Map<string, DbStockRow>();
  const canManageAll = !actor.roles || actor.roles.includes("admin");
  for (const line of lines) {
    const item = await getInventoryItem(db, line.inventoryItemId, actor.businessId);
    if (!item) throw new Error("Una carta del carrito ya no existe");
    if (!canManageAll && item.ownerUserId !== actor.id) throw new Error(`${item.product.name}: pertenece a otro propietario.`);
    if (line.quantity > item.availableQuantity) throw new Error(`${item.product.name}: solo quedan ${item.availableQuantity} unidades disponibles`);
    stockById.set(item.id, item);
    totalArs += line.quantity * line.unitPriceArs;
  }

  await inventoryTransaction(db, async (db) => {
    await db.query(`
      insert into sales (id, business_id, customer_name, sale_type, status, channel, total_ars, total_usd, payment_due_at, created_by, completed_at)
      values ($1, $2, $3, $4, $5, $6, $7, 0, nullif($8, '')::date, $9, case when $5 = 'paid' then now() else null end)
    `, [saleId, actor.businessId, input.customerName.trim() || "Venta sin nombre", input.saleType, status, input.channel.trim() || "mostrador", totalArs, paymentDueAt, actor.id]);

    for (const line of lines) {
      const item = stockById.get(line.inventoryItemId)!;
      await db.query(`
        insert into sale_items (id, business_id, sale_id, inventory_item_id, owner_user_id, quantity, unit_price_ars, line_total_ars, display_name, sku_snapshot)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      `, [crypto.randomUUID(), actor.businessId, saleId, line.inventoryItemId, item.ownerUserId || null, line.quantity, line.unitPriceArs, line.quantity * line.unitPriceArs, stockDisplayName(item), item.sku]);

      if (input.saleType === "reservation") {
        const reserved = await db.query<{ id: string }>(`
          update inventory_items
          set quantity_reserved = quantity_reserved + $1, updated_at = now()
          where id = $2 and business_id = $3
            and quantity_on_hand - quantity_reserved >= $1
          returning id
        `, [line.quantity, line.inventoryItemId, actor.businessId]);
        if (!reserved.rows[0]) throw new Error(`${item.product.name}: el stock disponible cambio mientras confirmabas.`);
        await db.query(`
          insert into reservations (id, business_id, inventory_item_id, quantity, status, channel, external_cart_id, idempotency_key)
          values ($1, $2, $3, $4, 'active', $5, $6, $7)
        `, [crypto.randomUUID(), actor.businessId, line.inventoryItemId, line.quantity, input.channel.trim() || "mostrador", saleId, `sale-reservation-${saleId}-${line.inventoryItemId}`]);
        await db.query(`
          insert into inventory_movements (id, business_id, inventory_item_id, movement_type, quantity_delta, reference_type, reference_id, idempotency_key, note, created_by)
          values ($1, $2, $3, 'reservation', 0, 'sale', $4, $5, $6, $7)
        `, [crypto.randomUUID(), actor.businessId, line.inventoryItemId, saleId, `movement-reservation-${saleId}-${line.inventoryItemId}`, `Reserva para ${input.customerName.trim() || "cliente"}`, actor.id]);
      } else {
        const sold = await db.query<{ id: string }>(`
          update inventory_items
          set quantity_on_hand = quantity_on_hand - $1, updated_at = now()
          where id = $2 and business_id = $3
            and quantity_on_hand - quantity_reserved >= $1
          returning id
        `, [line.quantity, line.inventoryItemId, actor.businessId]);
        if (!sold.rows[0]) throw new Error(`${item.product.name}: el stock disponible cambio mientras confirmabas.`);
        await db.query(`
          insert into inventory_movements (id, business_id, inventory_item_id, movement_type, quantity_delta, reference_type, reference_id, idempotency_key, note, created_by)
          values ($1, $2, $3, 'sale', $4, 'sale', $5, $6, $7, $8)
        `, [crypto.randomUUID(), actor.businessId, line.inventoryItemId, -line.quantity, saleId, `movement-sale-${saleId}-${line.inventoryItemId}`, `Venta a ${input.customerName.trim() || "cliente"} por $${line.quantity * line.unitPriceArs}`, actor.id]);
      }
      void item;
    }
    await writeAudit(db, actor, input.saleType === "reservation" ? "sale.reserve" : "sale.create", "sale", saleId, null, { ...input, totalArs, status });
  });
  if (input.saleType === "reservation") await moveSaleToRuleColumn(db, actor.businessId, saleId, true);
  const created = (await listSales(db, actor.businessId, saleId)).sales.find((sale) => sale.id === saleId);
  if (!created) throw new Error("No se pudo leer la operacion guardada");
  return created;
}

export async function completeReservationSale(db: PGlite, saleId: string, actor: AuthenticatedUser): Promise<SaleRecord> {
  if (!inventoryTransactions.has(db)) return inventoryTransaction(db, connection => completeReservationSale(connection, saleId, actor));
  const webOrder = await guardStoreOrder(db, saleId, actor.businessId);
  const sale = (await listSales(db, actor.businessId, saleId)).sales.find((row) => row.id === saleId);
  if (!sale || sale.saleType !== "reservation" || !["pending", "packed"].includes(sale.status)) throw new Error("La reserva ya no esta pendiente");
  const stockExceptions: Array<{ inventoryItemId: string; name: string; quantity: number; quantityOnHand: number; quantityReserved: number }> = [];
  await inventoryTransaction(db, async (db) => {
    if (webOrder) await db.query("select id from inventory_items where business_id=$1 and id=any($2::uuid[]) order by id for update", [actor.businessId, sale.lines.map(line=>line.inventoryItemId).filter(Boolean)]);
    for (const line of sale.lines) {
      if (!line.inventoryItemId) continue;
      const item = await getInventoryItem(db, line.inventoryItemId, actor.businessId);
      if (!item || item.quantityReserved < line.quantity || item.quantityOnHand < line.quantity) {
        if (webOrder) throw Object.assign(new Error("El stock del pedido web cambio. Revisalo antes de confirmar el pago."), { statusCode: 409 });
        if (item) {
          await db.query(`
            update inventory_items
            set quantity_reserved = greatest(0, quantity_reserved - $1),
              updated_at = now()
            where id = $2 and business_id = $3
          `, [line.quantity, line.inventoryItemId, actor.businessId]);
        }
        await db.query("update reservations set status = 'confirmed', confirmed_at = now() where business_id = $1 and external_cart_id = $2 and inventory_item_id = $3 and status = 'active'", [actor.businessId, saleId, line.inventoryItemId]);
        stockExceptions.push({
          inventoryItemId: line.inventoryItemId,
          name: line.name,
          quantity: line.quantity,
          quantityOnHand: item?.quantityOnHand || 0,
          quantityReserved: item?.quantityReserved || 0
        });
        continue;
      }
      await db.query("update inventory_items set quantity_on_hand = quantity_on_hand - $1, quantity_reserved = quantity_reserved - $1, updated_at = now() where id = $2 and business_id = $3", [line.quantity, line.inventoryItemId, actor.businessId]);
      await db.query("update reservations set status = 'confirmed', confirmed_at = now() where business_id = $1 and external_cart_id = $2 and inventory_item_id = $3 and status = 'active'", [actor.businessId, saleId, line.inventoryItemId]);
      await db.query(`
        insert into inventory_movements (id, business_id, inventory_item_id, movement_type, quantity_delta, reference_type, reference_id, idempotency_key, note, created_by)
        values ($1, $2, $3, 'reservation_sale', $4, 'sale', $5, $6, $7, $8)
      `, [crypto.randomUUID(), actor.businessId, line.inventoryItemId, -line.quantity, saleId, `movement-complete-${saleId}-${line.inventoryItemId}`, `Reserva cobrada a ${sale.customerName}`, actor.id]);
    }
    await settleOrderResellerAssignment(db, saleId, actor, "sale");
    await db.query("update sales set status = 'paid', amount_paid_ars = total_ars, amount_paid_usd = total_usd, completed_at = now() where id = $1 and business_id = $2", [saleId, actor.businessId]);
    await moveSaleToRuleColumn(db, actor.businessId, saleId, true);
    await writeAudit(db, actor, stockExceptions.length ? "sale.complete_stock_reconciled" : "sale.complete", "sale", saleId, sale, {
      status: "paid",
      stockReconciled: stockExceptions.length > 0,
      stockExceptions
    });
  });
  return (await listSales(db, actor.businessId, saleId)).sales.find((row) => row.id === saleId)!;
}

async function settleOrderResellerAssignment(
  db: PGlite,
  saleId: string,
  actor: AuthenticatedUser,
  action: "sale" | "return"
): Promise<void> {
  const assignment = await db.query<{ reseller_user_id: string }>(`
    select assigned_reseller_user_id as reseller_user_id
    from sales
    where id = $1 and business_id = $2 and assigned_reseller_user_id is not null
    limit 1
  `, [saleId, actor.businessId]);
  const resellerUserId = assignment.rows[0]?.reseller_user_id;
  if (!resellerUserId) return;
  const alreadySettled = await db.query<{ id: string }>(`
    select id from reseller_stock_events
    where business_id = $1 and reseller_user_id = $2 and reference_type = 'sale' and reference_id = $3 and event_type = $4
    limit 1
  `, [actor.businessId, resellerUserId, saleId, action]);
  if (alreadySettled.rows[0]) return;
  const assignedLines = await db.query<{ inventory_item_id: string; quantity: number }>(`
    select inventory_item_id, sum(quantity)::integer as quantity
    from reseller_stock_events
    where business_id = $1 and reseller_user_id = $2 and reference_type = 'sale' and reference_id = $3 and event_type = 'assign'
    group by inventory_item_id
  `, [actor.businessId, resellerUserId, saleId]);
  for (const line of assignedLines.rows) {
    const quantity = Number(line.quantity || 0);
    const quantityColumn = action === "sale" ? "quantity_sold" : "quantity_returned";
    const updated = await db.query<{ id: string }>(`
      update reseller_stock_assignments
      set ${quantityColumn} = ${quantityColumn} + $1, updated_at = now()
      where business_id = $2 and reseller_user_id = $3 and inventory_item_id = $4
        and quantity_sold + quantity_returned + $1 <= quantity_assigned
      returning id
    `, [quantity, actor.businessId, resellerUserId, line.inventory_item_id]);
    if (!updated.rows[0]) throw new Error("La asignacion del revendedor ya no coincide con la orden.");
    await db.query(`
      insert into reseller_stock_events (id, business_id, reseller_user_id, inventory_item_id, event_type, quantity, reference_type, reference_id, note, created_by)
      values ($1, $2, $3, $4, $5, $6, 'sale', $7, $8, $9)
    `, [crypto.randomUUID(), actor.businessId, resellerUserId, line.inventory_item_id, action, quantity, saleId, action === "sale" ? "Orden central cobrada" : "Orden central cancelada", actor.id]);
  }
}

export async function assignOrderToReseller(
  db: PGlite,
  saleId: string,
  resellerUserId: string,
  actor: AuthenticatedUser
): Promise<SaleRecord> {
  if (actor.roles && !actor.roles.includes("admin")) throw new Error("Se requiere rol administrador.");
  const normalizedResellerId = String(resellerUserId || "").trim();
  if (!normalizedResellerId) throw new Error("Elegi un revendedor.");

  await db.transaction(async (tx) => {
    const connection = tx as unknown as PGlite;
    const saleResult = await connection.query<Record<string, unknown>>(`
      select id, customer_name, status, assigned_reseller_user_id
      from sales
      where id = $1 and business_id = $2 and sale_type = 'reservation'
      for update
    `, [saleId, actor.businessId]);
    const sale = saleResult.rows[0];
    if (!sale) throw new Error("La orden ya no existe.");
    if (!["pending", "packed"].includes(String(sale.status))) throw new Error("Solo se pueden asignar ordenes pendientes o a embalar.");
    await guardStoreOrder(connection, saleId, actor.businessId, true);
    const currentResellerId = String(sale.assigned_reseller_user_id || "");
    if (currentResellerId === normalizedResellerId) return;
    if (currentResellerId) throw new Error("La orden ya esta asignada a otro revendedor.");

    const profileResult = await connection.query<Record<string, unknown>>(`
      select rp.credit_limit_ars, u.display_name
      from reseller_profiles rp
      join app_users u on u.id = rp.user_id and u.business_id = rp.business_id
      where rp.user_id = $1 and rp.business_id = $2 and u.active = true
      for update of rp
    `, [normalizedResellerId, actor.businessId]);
    const profile = profileResult.rows[0];
    if (!profile) throw new Error("Revendedor no encontrado o inactivo.");

    const lineResult = await connection.query<Record<string, unknown>>(`
      select si.inventory_item_id, sum(si.quantity)::integer as quantity,
        max(coalesce(cp.price_ars, 0)) as price_ars,
        max(p.name) as name
      from sale_items si
      left join inventory_items ii on ii.id = si.inventory_item_id and ii.business_id = si.business_id
      left join card_products p on p.id = ii.product_id
      left join current_prices cp on cp.inventory_item_id = ii.id
      where si.sale_id = $1 and si.business_id = $2
      group by si.inventory_item_id
      order by si.inventory_item_id
    `, [saleId, actor.businessId]);
    if (!lineResult.rows.length) throw new Error("La orden no tiene cartas para asignar.");
    if (lineResult.rows.some((line) => !line.inventory_item_id)) throw new Error("La orden contiene una linea sin stock vinculado y no se puede asignar completa.");

    const creditLimitArs = profile.credit_limit_ars == null ? null : Number(profile.credit_limit_ars);
    if (creditLimitArs !== null) {
      const assignedValue = await connection.query<{ total: string }>(`
        select coalesce(sum(greatest(0, rsa.quantity_assigned - rsa.quantity_sold - rsa.quantity_returned) * coalesce(cp.price_ars, 0)), 0)::text as total
        from reseller_stock_assignments rsa
        left join current_prices cp on cp.inventory_item_id = rsa.inventory_item_id
        where rsa.business_id = $1 and rsa.reseller_user_id = $2
      `, [actor.businessId, normalizedResellerId]);
      const pendingValue = await connection.query<{ total: string }>(`
        select coalesce(sum(rsr.quantity_requested * coalesce(cp.price_ars, rsr.price_ars_snapshot)), 0)::text as total
        from reseller_stock_requests rsr
        left join current_prices cp on cp.inventory_item_id = rsr.inventory_item_id
        where rsr.business_id = $1 and rsr.reseller_user_id = $2 and rsr.status = 'pending'
      `, [actor.businessId, normalizedResellerId]);
      const orderValue = lineResult.rows.reduce((sum, line) => sum + Number(line.quantity || 0) * Number(line.price_ars || 0), 0);
      const projected = Number(assignedValue.rows[0]?.total || 0) + Number(pendingValue.rows[0]?.total || 0) + orderValue;
      if (projected > creditLimitArs) throw new Error("La orden supera el limite de mercaderia del revendedor.");
    }

    for (const line of lineResult.rows) {
      const inventoryItemId = String(line.inventory_item_id);
      const quantity = Number(line.quantity || 0);
      const itemResult = await connection.query<Record<string, unknown>>(`
        select quantity_on_hand
        from inventory_items
        where id = $1 and business_id = $2 and active = true
        for update
      `, [inventoryItemId, actor.businessId]);
      if (!itemResult.rows[0]) throw new Error(`${String(line.name || "Una carta")}: ya no existe en inventario.`);
      const assignedResult = await connection.query<{ total: string }>(`
        select coalesce(sum(quantity_assigned - quantity_sold - quantity_returned), 0)::text as total
        from reseller_stock_assignments
        where business_id = $1 and inventory_item_id = $2
      `, [actor.businessId, inventoryItemId]);
      if (Number(assignedResult.rows[0]?.total || 0) + quantity > Number(itemResult.rows[0].quantity_on_hand || 0)) {
        throw new Error(`${String(line.name || "Una carta")}: no hay suficientes unidades fisicas para asignar la orden.`);
      }
      await connection.query(`
        insert into reseller_stock_assignments (id, business_id, reseller_user_id, inventory_item_id, quantity_assigned)
        values ($1, $2, $3, $4, $5)
        on conflict (business_id, reseller_user_id, inventory_item_id)
        do update set quantity_assigned = reseller_stock_assignments.quantity_assigned + excluded.quantity_assigned, updated_at = now()
      `, [crypto.randomUUID(), actor.businessId, normalizedResellerId, inventoryItemId, quantity]);
      await connection.query(`
        insert into reseller_stock_events (id, business_id, reseller_user_id, inventory_item_id, event_type, quantity, reference_type, reference_id, note, created_by)
        values ($1, $2, $3, $4, 'assign', $5, 'sale', $6, $7, $8)
      `, [crypto.randomUUID(), actor.businessId, normalizedResellerId, inventoryItemId, quantity, saleId, `Orden ${String(sale.customer_name || "sin nombre")}`, actor.id]);
    }

    await connection.query(`
      update sales
      set assigned_reseller_user_id = $1, assigned_reseller_at = now(), assigned_reseller_by = $2
      where id = $3 and business_id = $4
    `, [normalizedResellerId, actor.id, saleId, actor.businessId]);
    await writeAudit(connection, actor, "sale.reseller.assign", "sale", saleId, sale, {
      resellerUserId: normalizedResellerId,
      resellerName: String(profile.display_name || ""),
      units: lineResult.rows.reduce((sum, line) => sum + Number(line.quantity || 0), 0)
    });
  });

  const updated = (await listSales(db, actor.businessId, saleId)).sales.find((sale) => sale.id === saleId);
  if (!updated) throw new Error("No se pudo leer la orden asignada.");
  return updated;
}

export async function updateReservationSaleLines(db: PGlite, saleId: string, input: UpdateReservationSaleLinesInput, actor: AuthenticatedUser): Promise<SaleRecord> {
  if (!Array.isArray(input.lines) || !input.lines.length) throw new Error("La orden debe conservar al menos una carta.");
  const desiredLines = input.lines.map((raw) => {
    const quantity = Number(raw.quantity);
    const priceCurrency = String(raw.priceCurrency || "ARS") as "ARS" | "USD" | "FREE";
    if (!Number.isInteger(quantity) || quantity <= 0) throw new Error("Las cantidades deben ser enteros positivos.");
    if (!(["ARS", "USD", "FREE"] as const).includes(priceCurrency)) throw new Error("La moneda del precio no es valida.");
    const unitPriceArs = priceCurrency === "ARS" ? Number(raw.unitPriceArs || 0) : 0;
    const unitPriceUsd = priceCurrency === "USD" ? Number(raw.unitPriceUsd || 0) : 0;
    if (!Number.isFinite(unitPriceArs) || unitPriceArs < 0 || !Number.isFinite(unitPriceUsd) || unitPriceUsd < 0) throw new Error("El precio de venta no es valido.");
    return {
      saleItemId: String(raw.saleItemId || "").trim(),
      inventoryItemId: String(raw.inventoryItemId || "").trim(),
      quantity,
      priceCurrency,
      unitPriceArs,
      unitPriceUsd
    };
  });
  const duplicateSaleItemIds = desiredLines.map((line) => line.saleItemId).filter(Boolean);
  if (new Set(duplicateSaleItemIds).size !== duplicateSaleItemIds.length) throw new Error("Hay lineas repetidas en la edicion.");

  await db.transaction(async (tx) => {
    const connection = tx as unknown as PGlite;
    const saleResult = await connection.query<Record<string, unknown>>(`
      select id, created_by, customer_name, channel, status, assigned_reseller_user_id
      from sales
      where id = $1 and business_id = $2 and sale_type = 'reservation'
      for update
    `, [saleId, actor.businessId]);
    const sale = saleResult.rows[0];
    if (!sale) throw new Error("La orden ya no existe.");
    if (!["pending", "packed"].includes(String(sale.status))) throw new Error("Solo se pueden editar ordenes pendientes o a embalar.");
    await guardStoreOrder(connection, saleId, actor.businessId, true);
    if (sale.assigned_reseller_user_id) throw new Error("La orden ya fue entregada a un revendedor y sus cartas no se pueden modificar.");
    const canManageAll = !actor.roles || actor.roles.includes("admin");
    if (!canManageAll && String(sale.created_by || "") !== actor.id) throw new Error("No podes editar una orden creada por otro usuario.");

    const currentResult = await connection.query<Record<string, unknown>>(`
      select id, inventory_item_id, quantity, unit_price_ars, unit_price_usd, price_currency, packed_at
      from sale_items
      where sale_id = $1 and business_id = $2
      order by id
    `, [saleId, actor.businessId]);
    const currentById = new Map(currentResult.rows.map((row) => [String(row.id), row]));
    const desiredInventoryTotals = new Map<string, number>();
    const currentInventoryTotals = new Map<string, number>();
    for (const row of currentResult.rows) {
      const inventoryItemId = String(row.inventory_item_id || "");
      if (inventoryItemId) currentInventoryTotals.set(inventoryItemId, (currentInventoryTotals.get(inventoryItemId) || 0) + Number(row.quantity || 0));
    }
    for (const line of desiredLines) {
      const current = line.saleItemId ? currentById.get(line.saleItemId) : undefined;
      if (line.saleItemId && !current) throw new Error("Una linea de la orden cambio mientras la editabas. Volve a abrirla.");
      const currentInventoryItemId = current ? String(current.inventory_item_id || "") : "";
      if (currentInventoryItemId && line.inventoryItemId && line.inventoryItemId !== currentInventoryItemId) throw new Error("No se puede reemplazar una carta existente desde la misma linea.");
      const inventoryItemId = currentInventoryItemId || line.inventoryItemId;
      if (!current && !inventoryItemId) throw new Error("Falta identificar la carta agregada.");
      line.inventoryItemId = inventoryItemId;
      if (inventoryItemId) desiredInventoryTotals.set(inventoryItemId, (desiredInventoryTotals.get(inventoryItemId) || 0) + line.quantity);
    }

    const touchedInventoryIds = new Set([...currentInventoryTotals.keys(), ...desiredInventoryTotals.keys()]);
    const stockById = new Map<string, DbStockRow>();
    for (const inventoryItemId of touchedInventoryIds) {
      await connection.query("select id from inventory_items where id = $1 and business_id = $2 for update", [inventoryItemId, actor.businessId]);
      const item = await getInventoryItem(connection, inventoryItemId, actor.businessId);
      if (!item) throw new Error("Una carta vinculada a la orden ya no existe en inventario.");
      if (!canManageAll && item.ownerUserId !== actor.id) throw new Error(`${item.product.name}: pertenece a otro propietario.`);
      const delta = (desiredInventoryTotals.get(inventoryItemId) || 0) - (currentInventoryTotals.get(inventoryItemId) || 0);
      if (delta > item.availableQuantity) throw new Error(`${item.product.name}: solo quedan ${item.availableQuantity} unidades adicionales disponibles.`);
      stockById.set(inventoryItemId, item);
    }

    const desiredIds = new Set(desiredLines.map((line) => line.saleItemId).filter(Boolean));
    for (const row of currentResult.rows) {
      if (!desiredIds.has(String(row.id))) await connection.query("delete from sale_items where id = $1 and business_id = $2", [String(row.id), actor.businessId]);
    }
    for (const line of desiredLines) {
      const current = line.saleItemId ? currentById.get(line.saleItemId) : undefined;
      const lineTotalArs = line.priceCurrency === "ARS" ? line.quantity * line.unitPriceArs : 0;
      const lineTotalUsd = line.priceCurrency === "USD" ? line.quantity * line.unitPriceUsd : 0;
      if (current) {
        await connection.query(`
          update sale_items
          set quantity = $1,
              unit_price_ars = $2,
              unit_price_usd = $3,
              line_total_ars = $4,
              line_total_usd = $5,
              price_currency = $6,
              packed_at = case when quantity = $1 then packed_at else null end
          where id = $7 and business_id = $8
        `, [line.quantity, line.unitPriceArs, line.unitPriceUsd, lineTotalArs, lineTotalUsd, line.priceCurrency, line.saleItemId, actor.businessId]);
      } else {
        const item = stockById.get(line.inventoryItemId)!;
        await connection.query(`
          insert into sale_items (
            id, business_id, sale_id, inventory_item_id, owner_user_id, quantity,
            unit_price_ars, unit_price_usd, line_total_ars, line_total_usd,
            price_currency, display_name, sku_snapshot
          ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        `, [crypto.randomUUID(), actor.businessId, saleId, item.id, item.ownerUserId || null, line.quantity, line.unitPriceArs, line.unitPriceUsd, lineTotalArs, lineTotalUsd, line.priceCurrency, stockDisplayName(item), item.sku]);
      }
    }

    for (const inventoryItemId of touchedInventoryIds) {
      const previousQuantity = currentInventoryTotals.get(inventoryItemId) || 0;
      const nextQuantity = desiredInventoryTotals.get(inventoryItemId) || 0;
      const delta = nextQuantity - previousQuantity;
      if (delta) {
        const adjusted = await connection.query<{ id: string }>(`
          update inventory_items
          set quantity_reserved = greatest(0, quantity_reserved + $1), updated_at = now()
          where id = $2 and business_id = $3
            and ($1 <= 0 or quantity_on_hand - quantity_reserved >= $1)
          returning id
        `, [delta, inventoryItemId, actor.businessId]);
        if (!adjusted.rows[0]) throw new Error(`${stockById.get(inventoryItemId)?.product.name || "Carta"}: el stock disponible cambio mientras guardabas.`);
      }
      await connection.query(`
        update reservations
        set status = 'released', released_at = now()
        where business_id = $1 and external_cart_id = $2 and inventory_item_id = $3 and status = 'active'
      `, [actor.businessId, saleId, inventoryItemId]);
      if (nextQuantity > 0) {
        await connection.query(`
          insert into reservations (id, business_id, inventory_item_id, quantity, status, channel, external_cart_id, idempotency_key)
          values ($1, $2, $3, $4, 'active', $5, $6, $7)
        `, [crypto.randomUUID(), actor.businessId, inventoryItemId, nextQuantity, String(sale.channel || "mostrador"), saleId, `order-edit-${saleId}-${inventoryItemId}-${crypto.randomUUID()}`]);
      }
      if (delta) {
        await connection.query(`
          insert into inventory_movements (id, business_id, inventory_item_id, movement_type, quantity_delta, reference_type, reference_id, idempotency_key, note, created_by)
          values ($1, $2, $3, 'reservation', 0, 'sale', $4, $5, $6, $7)
        `, [crypto.randomUUID(), actor.businessId, inventoryItemId, saleId, `order-edit-movement-${crypto.randomUUID()}`, `Reserva ajustada ${delta > 0 ? "+" : ""}${delta} al editar orden`, actor.id]);
      }
    }
    await connection.query(`
      update sales
      set total_ars = coalesce((select sum(line_total_ars) from sale_items where sale_id = $1 and business_id = $2), 0),
          total_usd = coalesce((select sum(line_total_usd) from sale_items where sale_id = $1 and business_id = $2), 0)
      where id = $1 and business_id = $2
    `, [saleId, actor.businessId]);
    await syncSalePackedStatus(connection, actor.businessId, saleId);
    await writeAudit(connection, actor, "sale.lines.update", "sale", saleId, currentResult.rows, desiredLines);
  });
  await moveSaleToRuleColumn(db, actor.businessId, saleId, true);
  const updated = (await listSales(db, actor.businessId, saleId)).sales.find((sale) => sale.id === saleId);
  if (!updated) throw new Error("No se pudo leer la orden actualizada.");
  return updated;
}

export async function updateSalePayment(db: PGlite, saleId: string, amountPaidArs: number | undefined, actor: AuthenticatedUser, paymentDueAt?: string, amountPaidUsd?: number): Promise<SaleRecord> {
  if (!inventoryTransactions.has(db)) return inventoryTransaction(db, connection => updateSalePayment(connection, saleId, amountPaidArs, actor, paymentDueAt, amountPaidUsd));
  await guardStoreOrder(db, saleId, actor.businessId);
  const amount = amountPaidArs === undefined ? null : Math.max(0, Number(amountPaidArs) || 0);
  const amountUsd = amountPaidUsd === undefined ? null : Math.max(0, Number(amountPaidUsd) || 0);
  await db.query(`
    update sales
    set
      amount_paid_ars = coalesce($1::numeric, amount_paid_ars),
      amount_paid_usd = coalesce($2::numeric, amount_paid_usd),
      payment_due_at = case when $3::text is null then payment_due_at else nullif($3, '')::date end
    where id = $4 and business_id = $5
  `, [amount, amountUsd, paymentDueAt === undefined ? null : paymentDueAt, saleId, actor.businessId]);
  await writeAudit(db, actor, "sale.payment.update", "sale", saleId, null, { amountPaidArs: amount, amountPaidUsd: amountUsd, paymentDueAt });
  await moveSaleToRuleColumn(db, actor.businessId, saleId, true);
  const sale = (await listSales(db, actor.businessId, saleId)).sales.find((row) => row.id === saleId);
  if (!sale) throw new Error("La orden ya no existe.");
  return sale;
}

export async function updateSaleInternalNote(db: PGlite, saleId: string, internalNote: string, actor: AuthenticatedUser): Promise<SaleRecord> {
  const note = String(internalNote || "").trim();
  await db.query("update sales set internal_note = $1 where id = $2 and business_id = $3", [note, saleId, actor.businessId]);
  await writeAudit(db, actor, "sale.note.update", "sale", saleId, null, { internalNote: note });
  const sale = (await listSales(db, actor.businessId, saleId)).sales.find((row) => row.id === saleId);
  if (!sale) throw new Error("La orden ya no existe.");
  return sale;
}

export async function updateSaleMessageSent(db: PGlite, saleId: string, sent: boolean, actor: AuthenticatedUser): Promise<SaleRecord> {
  await db.query("update sales set message_sent_at = case when $1 then coalesce(message_sent_at, now()) else null end where id = $2 and business_id = $3", [sent, saleId, actor.businessId]);
  await writeAudit(db, actor, "sale.message_sent.update", "sale", saleId, null, { messageSent: sent });
  const sale = (await listSales(db, actor.businessId, saleId)).sales.find((row) => row.id === saleId);
  if (!sale) throw new Error("La orden ya no existe.");
  return sale;
}

export async function updateSaleItemPacked(db: PGlite, saleItemId: string, packed: boolean, actor: AuthenticatedUser): Promise<SaleRecord> {
  const row = await db.query<{ sale_id: string }>("select sale_id from sale_items where id = $1 and business_id = $2 limit 1", [saleItemId, actor.businessId]);
  const saleId = row.rows[0]?.sale_id;
  if (!saleId) throw new Error("La linea de orden ya no existe.");
  await db.query("update sale_items set packed_at = case when $1 then coalesce(packed_at, now()) else null end where id = $2 and business_id = $3", [packed, saleItemId, actor.businessId]);
  await syncSalePackedStatus(db, actor.businessId, saleId);
  await writeAudit(db, actor, "sale.item.pack", "sale_item", saleItemId, null, { packed });
  await moveSaleToRuleColumn(db, actor.businessId, saleId, true);
  const sale = (await listSales(db, actor.businessId, saleId)).sales.find((item) => item.id === saleId);
  if (!sale) throw new Error("La orden ya no existe.");
  return sale;
}

export async function markSalePacked(db: PGlite, saleId: string, actor: AuthenticatedUser): Promise<SaleRecord> {
  if (!inventoryTransactions.has(db)) return inventoryTransaction(db, connection => markSalePacked(connection, saleId, actor));
  await guardStoreOrder(db, saleId, actor.businessId);
  const sale = (await listSales(db, actor.businessId, saleId)).sales.find((row) => row.id === saleId);
  if (!sale || sale.saleType !== "reservation" || !["pending", "packed", "paid"].includes(sale.status)) throw new Error("La orden no esta pendiente.");
  await db.query("update sale_items set packed_at = coalesce(packed_at, now()) where sale_id = $1 and business_id = $2", [saleId, actor.businessId]);
  await db.query("update sales set status = case when status = 'paid' then status else 'packed' end where id = $1 and business_id = $2", [saleId, actor.businessId]);
  await writeAudit(db, actor, "sale.pack", "sale", saleId, sale, { status: "packed" });
  await moveSaleToRuleColumn(db, actor.businessId, saleId, true);
  return (await listSales(db, actor.businessId, saleId)).sales.find((row) => row.id === saleId)!;
}

export async function markSaleDelivered(db: PGlite, saleId: string, actor: AuthenticatedUser): Promise<SaleRecord> {
  const sale = (await listSales(db, actor.businessId, saleId)).sales.find((row) => row.id === saleId);
  if (!sale || sale.saleType !== "reservation" || sale.status !== "paid") throw new Error("La orden tiene que estar pagada antes de entregarla.");
  await db.query("update sales set status = 'delivered' where id = $1 and business_id = $2", [saleId, actor.businessId]);
  await writeAudit(db, actor, "sale.deliver", "sale", saleId, sale, { status: "delivered" });
  await moveSaleToRuleColumn(db, actor.businessId, saleId, true);
  return (await listSales(db, actor.businessId, saleId)).sales.find((row) => row.id === saleId)!;
}

export async function mergeDuplicateCustomerOrders(db: PGlite, actor: AuthenticatedUser): Promise<{ merged: number; groups: Array<{ customerName: string; mergedOrders: number }> }> {
  const rows = await db.query<Record<string, unknown>>(`
    select id, customer_name, channel, total_ars, total_usd, amount_paid_ars, amount_paid_usd, payment_due_at, message_sent_at, created_at
    from sales
    where business_id = $1
      and sale_type = 'reservation'
      and status in ('pending', 'packed')
      and not exists (select 1 from store_orders w where w.sale_id=sales.id)
    order by created_at asc
  `, [actor.businessId]);
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const row of rows.rows) {
    const key = normalizeBuyerKey(`${row.channel || ""}:${row.customer_name || ""}`);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) || []), row]);
  }

  const mergedGroups: Array<{ customerName: string; mergedOrders: number }> = [];
  await inventoryTransaction(db, async (db) => {
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const keeper = group[0];
      const duplicateIds = group.slice(1).map((row) => String(row.id));
      const allIds = group.map((row) => String(row.id));
      const totalArs = group.reduce((sum, row) => sum + Number(row.total_ars || 0), 0);
      const totalUsd = group.reduce((sum, row) => sum + Number(row.total_usd || 0), 0);
      const amountPaidArs = group.reduce((sum, row) => sum + Number(row.amount_paid_ars || 0), 0);
      const amountPaidUsd = group.reduce((sum, row) => sum + Number(row.amount_paid_usd || 0), 0);
      const paymentDueAt = group.map((row) => toIsoDate(row.payment_due_at) || "").filter(Boolean).sort()[0] || "";
      const messageSentAt = group.map((row) => row.message_sent_at ? String(row.message_sent_at) : "").filter(Boolean).sort()[0] || "";

      await db.query("update sale_items set sale_id = $1 where business_id = $2 and sale_id = any($3::uuid[])", [keeper.id, actor.businessId, duplicateIds]);
      await db.query("update reservations set external_cart_id = $1 where business_id = $2 and external_cart_id = any($3::text[])", [String(keeper.id), actor.businessId, duplicateIds]);
      await db.query("delete from sales where business_id = $1 and id = any($2::uuid[])", [actor.businessId, duplicateIds]);
      const packed = await db.query<{ total: number; packed: number }>(`
        select count(*)::integer as total, count(packed_at)::integer as packed
        from sale_items
        where business_id = $1 and sale_id = $2
      `, [actor.businessId, keeper.id]);
      const packedRow = packed.rows[0];
      const nextStatus = Number(packedRow?.total || 0) > 0 && Number(packedRow?.total || 0) === Number(packedRow?.packed || 0) ? "packed" : "pending";
      await db.query(`
        update sales
        set total_ars = $1,
            total_usd = $2,
            amount_paid_ars = $3,
            amount_paid_usd = $4,
            payment_due_at = nullif($5, '')::date,
            message_sent_at = nullif($6, '')::timestamptz,
            status = $7
        where id = $8 and business_id = $9
      `, [totalArs, totalUsd, amountPaidArs, amountPaidUsd, paymentDueAt, messageSentAt, nextStatus, keeper.id, actor.businessId]);
      await writeAudit(db, actor, "sale.merge_duplicates", "sale", String(keeper.id), { saleIds: allIds }, { keptSaleId: String(keeper.id), mergedSaleIds: duplicateIds });
      mergedGroups.push({ customerName: String(keeper.customer_name || ""), mergedOrders: duplicateIds.length });
    }
  });
  return { merged: mergedGroups.reduce((sum, group) => sum + group.mergedOrders, 0), groups: mergedGroups };
}

export async function cancelReservationSale(db: PGlite, saleId: string, actor: AuthenticatedUser): Promise<SaleRecord> {
  if (!inventoryTransactions.has(db)) return inventoryTransaction(db, connection => cancelReservationSale(connection, saleId, actor));
  await db.query("select id from sales where id=$1 and business_id=$2 for update", [saleId, actor.businessId]);
  const sale = (await listSales(db, actor.businessId, saleId)).sales.find((row) => row.id === saleId);
  if (!sale || sale.saleType !== "reservation" || !["pending", "packed"].includes(sale.status)) throw new Error("La reserva ya no esta pendiente");
  await inventoryTransaction(db, async (db) => {
    for (const line of sale.lines) {
      if (!line.inventoryItemId) continue;
      await db.query("update inventory_items set quantity_reserved = greatest(0, quantity_reserved - $1), updated_at = now() where id = $2 and business_id = $3", [line.quantity, line.inventoryItemId, actor.businessId]);
      await db.query("update reservations set status = 'released', released_at = now() where business_id = $1 and external_cart_id = $2 and inventory_item_id = $3 and status = 'active'", [actor.businessId, saleId, line.inventoryItemId]);
      await db.query(`
        insert into inventory_movements (id, business_id, inventory_item_id, movement_type, quantity_delta, reference_type, reference_id, idempotency_key, note, created_by)
        values ($1, $2, $3, 'reservation_release', 0, 'sale', $4, $5, $6, $7)
      `, [crypto.randomUUID(), actor.businessId, line.inventoryItemId, saleId, `movement-cancel-${saleId}-${line.inventoryItemId}`, `Reserva cancelada de ${sale.customerName}`, actor.id]);
    }
    await settleOrderResellerAssignment(db, saleId, actor, "return");
    await db.query("update sales set status = 'cancelled', cancelled_at = now() where id = $1 and business_id = $2", [saleId, actor.businessId]);
    await moveSaleToRuleColumn(db, actor.businessId, saleId, true);
    await writeAudit(db, actor, "sale.cancel", "sale", saleId, sale, { status: "cancelled" });
  });
  return (await listSales(db, actor.businessId, saleId)).sales.find((row) => row.id === saleId)!;
}

export async function listPurchases(db: PGlite, businessId = demoBusinessId): Promise<{ purchases: PurchaseRecord[] }> {
  const result = await db.query<Record<string, unknown>>(`
    select pu.id, pu.seller_name, pu.status, pu.total_ars, pu.note, pu.created_at,
      pi.inventory_item_id, pi.quantity, pi.unit_cost_ars, pi.line_total_ars, ii.sku, p.name
    from purchases pu
    left join purchase_items pi on pi.purchase_id = pu.id
    left join inventory_items ii on ii.id = pi.inventory_item_id
    left join card_products p on p.id = ii.product_id
    where pu.business_id = $1
    order by pu.created_at desc, pi.id
  `, [businessId]);
  const records = new Map<string, PurchaseRecord>();
  for (const row of result.rows) {
    const id = String(row.id);
    const record = records.get(id) || {
      id,
      sellerName: String(row.seller_name || ""),
      status: String(row.status) as PurchaseRecord["status"],
      totalArs: Number(row.total_ars || 0),
      note: String(row.note || ""),
      createdAt: String(row.created_at),
      lines: []
    };
    if (row.inventory_item_id) record.lines.push({
      inventoryItemId: String(row.inventory_item_id),
      quantity: Number(row.quantity),
      unitCostArs: Number(row.unit_cost_ars),
      lineTotalArs: Number(row.line_total_ars),
      name: String(row.name || ""),
      sku: String(row.sku || "")
    });
    records.set(id, record);
  }
  return { purchases: [...records.values()] };
}

export async function createPurchase(db: PGlite, input: CreatePurchaseInput, actor: AuthenticatedUser): Promise<PurchaseRecord> {
  if (!input.lines?.length) throw new Error("Agrega al menos una carta a la compra");
  const lines = input.lines.map((line) => ({ ...line, inventoryItemId: line.inventoryItemId ? String(line.inventoryItemId) : "", priceChartingId: line.priceChartingId ? String(line.priceChartingId) : "", quantity: Number(line.quantity), unitCostArs: Number(line.unitCostArs) }));
  for (const line of lines) {
    if (!line.inventoryItemId && !line.priceChartingId) throw new Error("Falta identificar una carta de la compra");
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) throw new Error("Las cantidades de compra deben ser enteros positivos");
    if (!Number.isFinite(line.unitCostArs) || line.unitCostArs < 0) throw new Error("El costo de compra no es valido");
    if (line.inventoryItemId && !(await getInventoryItem(db, line.inventoryItemId, actor.businessId))) throw new Error("Una carta de la compra ya no existe");
    if (line.priceChartingId && !(await getPriceChartingCacheEntry(db, line.priceChartingId))) throw new Error(`PriceCharting ID ${line.priceChartingId} no existe en el cache local`);
  }
  const purchaseId = crypto.randomUUID();
  const totalArs = lines.reduce((sum, line) => sum + line.quantity * line.unitCostArs, 0);
  await inventoryTransaction(db, async (db) => {
    await db.query(`
      insert into purchases (id, business_id, seller_name, total_ars, note, created_by)
      values ($1, $2, $3, $4, $5, $6)
    `, [purchaseId, actor.businessId, input.sellerName.trim() || "Compra sin nombre", totalArs, input.note || "", actor.id]);
    for (const line of lines) {
      const inventoryItemId = line.inventoryItemId || await resolveInventoryItemForPriceChartingPurchase(db, line.priceChartingId, actor);
      await db.query(`
        insert into purchase_items (id, business_id, purchase_id, inventory_item_id, quantity, unit_cost_ars, line_total_ars)
        values ($1, $2, $3, $4, $5, $6, $7)
      `, [crypto.randomUUID(), actor.businessId, purchaseId, inventoryItemId, line.quantity, line.unitCostArs, line.quantity * line.unitCostArs]);
      await db.query("update inventory_items set quantity_on_hand = quantity_on_hand + $1, updated_at = now() where id = $2 and business_id = $3", [line.quantity, inventoryItemId, actor.businessId]);
      await db.query(`
        insert into inventory_movements (id, business_id, inventory_item_id, movement_type, quantity_delta, unit_cost_ars, reference_type, reference_id, idempotency_key, note, created_by)
        values ($1, $2, $3, 'purchase', $4, $5, 'purchase', $6, $7, $8, $9)
      `, [crypto.randomUUID(), actor.businessId, inventoryItemId, line.quantity, line.unitCostArs, purchaseId, `movement-purchase-${purchaseId}-${inventoryItemId}`, `Compra a ${input.sellerName.trim() || "proveedor"}`, actor.id]);
    }
    await writeAudit(db, actor, "purchase.create", "purchase", purchaseId, null, { ...input, totalArs });
  });
  return (await listPurchases(db, actor.businessId)).purchases.find((row) => row.id === purchaseId)!;
}

async function getPriceChartingCacheEntry(db: PGlite, priceChartingId: string): Promise<PriceChartingCacheEntry | null> {
  const result = await db.query<Record<string, unknown>>(`
    select pce.pricecharting_id, pce.canonical_url, pce.source_url, pce.product_name,
      pce.normalized_name, pce.expansion_name, pce.normalized_expansion, pce.card_number,
      pce.language_group, pce.loose_price_usd,
      coalesce(nullif(pic.public_url, ''), nullif(direct_cie.image_url, ''), nullif(tcg_match.image_url, ''), nullif(pic.source_image_url, ''), nullif(pce.image_url, ''), '') as image_url,
      tcg_price.tcgplayer_price_usd,
      tcg_price.tcgplayer_subtype,
      pce.search_key, pce.imported_at
    from pricecharting_cache_entries pce
    left join pricecharting_image_cache pic using (pricecharting_id)
    left join card_index_entries direct_cie on direct_cie.pricecharting_id = pce.pricecharting_id
    left join lateral (
      select cie.image_url, cie.tcgplayer_product_id
      from card_index_entries cie
      where cie.pricecharting_id like 'tcgcsv-%'
        and (coalesce(cie.image_url, '') <> '' or coalesce(cie.tcgplayer_product_id, '') <> '')
        and cie.language_group = pce.language_group
        and cie.normalized_expansion = pce.normalized_expansion
        and regexp_replace(lower(split_part(coalesce(cie.card_number, ''), '/', 1)), '^0+', '') =
            regexp_replace(lower(split_part(coalesce(pce.card_number, ''), '/', 1)), '^0+', '')
      order by case when coalesce(cie.image_url, '') <> '' then 0 else 1 end, cie.updated_at desc
      limit 1
    ) tcg_match on true
    left join lateral (
      select coalesce(tpce.market_price_usd, tpce.mid_price_usd, tpce.low_price_usd, tpce.direct_low_price_usd, tpce.high_price_usd) as tcgplayer_price_usd,
        tpce.sub_type_name as tcgplayer_subtype
      from tcgplayer_price_cache_entries tpce
      where tpce.tcgplayer_product_id = coalesce(nullif(direct_cie.tcgplayer_product_id, ''), nullif(tcg_match.tcgplayer_product_id, ''))
        and coalesce(tpce.market_price_usd, tpce.mid_price_usd, tpce.low_price_usd, tpce.direct_low_price_usd, tpce.high_price_usd) is not null
      order by case when lower(tpce.sub_type_name) in ('', 'normal') then 0 else 1 end,
        tpce.market_price_usd desc nulls last
      limit 1
    ) tcg_price on true
    where pce.pricecharting_id = $1
    limit 1
  `, [priceChartingId]);
  const row = result.rows[0];
  return row ? {
    priceChartingId: String(row.pricecharting_id),
    canonicalUrl: String(row.canonical_url || ""),
    sourceUrl: String(row.source_url || ""),
    productName: String(row.product_name || ""),
    normalizedName: String(row.normalized_name || ""),
    expansionName: String(row.expansion_name || ""),
    normalizedExpansion: String(row.normalized_expansion || ""),
    cardNumber: String(row.card_number || ""),
    finish: inferFinishFromPriceChartingName(String(row.product_name || ""), String(row.canonical_url || "")),
    loosePriceUsd: optionalNumber(row.loose_price_usd) ?? null,
    tcgplayerPriceUsd: optionalNumber(row.tcgplayer_price_usd) ?? null,
    tcgplayerSubtype: String(row.tcgplayer_subtype || ""),
    imageUrl: String(row.image_url || ""),
    languageGroup: inferLanguageGroup(String(row.expansion_name || ""), String(row.product_name || ""), String(row.canonical_url || ""), String(row.language_group || "")),
    searchKey: String(row.search_key || ""),
    importedAt: String(row.imported_at)
  } : null;
}

async function resolveInventoryItemForPriceChartingPurchase(db: PGlite, priceChartingId: string, actor: AuthenticatedUser): Promise<string> {
  const existing = await db.query<{ inventory_item_id: string }>(`
    select ii.id as inventory_item_id
    from external_identifiers ei
    join external_sources es on es.id = ei.source_id
    join inventory_items ii on ii.product_id = ei.product_id
      and (ei.variant_id is null or ii.variant_id = ei.variant_id)
    join card_variants v on v.id = ii.variant_id
    where ei.business_id = $1 and es.name = 'pricecharting' and ei.external_id = $2
    order by case when upper(coalesce(v.language, '')) in ('EN', '') then 0 else 1 end, ii.created_at desc
    limit 1
  `, [actor.businessId, priceChartingId]);
  if (existing.rows[0]) return String(existing.rows[0].inventory_item_id);

  const entry = await getPriceChartingCacheEntry(db, priceChartingId);
  if (!entry) throw new Error(`PriceCharting ID ${priceChartingId} no existe en el cache local`);
  const productId = crypto.randomUUID();
  const variantId = crypto.randomUUID();
  const itemId = crypto.randomUUID();
  const sku = `PKM-PC-${entry.priceChartingId}`;
  const finish = inferFinishFromPriceChartingName(entry.productName);
  await db.query(`
    insert into card_products (id, business_id, name, expansion, card_number, image_url, notes)
    values ($1, $2, $3, $4, $5, $6, $7)
  `, [productId, actor.businessId, cleanPriceChartingProductName(entry.productName), entry.expansionName, entry.cardNumber || null, entry.imageUrl || null, "Creado desde compra PriceCharting"]);
  await db.query(`
    insert into card_variants (id, business_id, product_id, language, condition, finish)
    values ($1, $2, $3, 'EN', 'NM', $4)
  `, [variantId, actor.businessId, productId, finish]);
  await db.query(`
    insert into inventory_items (id, business_id, sku, product_id, variant_id, location, quantity_on_hand, quantity_reserved, active)
    values ($1, $2, $3, $4, $5, '', 0, 0, true)
  `, [itemId, actor.businessId, sku, productId, variantId]);
  await db.query(`
    insert into current_prices (inventory_item_id, business_id, price_ars, price_usd, manual_override)
    values ($1, $2, 0, $3, true)
  `, [itemId, actor.businessId, entry.loosePriceUsd]);
  await upsertExternalIdentifier(db, actor.businessId, productId, variantId, "pricecharting", entry.priceChartingId, entry.canonicalUrl);
  await writeAudit(db, actor, "inventory.create_from_purchase", "inventory_item", itemId, null, { priceChartingId: entry.priceChartingId, sku });
  return itemId;
}

function inferFinishFromPriceChartingName(...values: string[]): string {
  const normalizedName = normalizeImportText(values.filter(Boolean).join(" "));
  if (normalizedName.includes("reverse holo")) return "reverse holo";
  if (normalizedName.includes("cosmos holo")) return "cosmos holo";
  if (normalizedName.includes("holo")) return "holo";
  if (normalizedName.includes("master ball")) return "master ball";
  if (normalizedName.includes("poke ball")) return "poke ball";
  return "normal";
}

function cleanPriceChartingProductName(name: string): string {
  return String(name || "")
    .replace(/\s*\[(?:reverse holo|cosmos holo|holo|master ball|poke ball|pokemon center)\]\s*/ig, " ")
    .replace(/\s+(?:reverse holo|cosmos holo|holo)$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function inferLanguageGroup(...values: string[]): LanguageGroup {
  const text = normalizeImportText(values.filter(Boolean).join(" "));
  const tokens = new Set(text.split(" ").filter(Boolean));
  const chineseSignals = [
    "chinese", "simplified", "traditional", "taiwan", "hong kong",
    "zh cn", "zh tw"
  ];
  if (chineseSignals.some((signal) => text.includes(signal))) return "chinese";
  if (["zh", "cn", "chs", "cht", "china"].some((signal) => tokens.has(signal))) return "chinese";

  const japaneseBucketSignals = [
    "japanese", "japan",
    "korean", "korea",
    "indonesia", "indonesian",
    "thai", "thailand",
    "vietnam", "vietnamese", "asia", "asian"
  ];
  if (japaneseBucketSignals.some((signal) => text.includes(signal))) return "japanese";
  if (["jp", "ja", "kr", "ko"].some((signal) => tokens.has(signal))) return "japanese";

  return "english";
}

export async function listClaimPlans(db: PGlite, businessId = demoBusinessId): Promise<{ plans: ClaimPlan[] }> {
  const rows = await db.query<Record<string, unknown>>(`
    select cp.id as plan_id, cp.name as plan_name, cp.status as plan_status,
      cp.target_date, cp.ai_prompt, cp.published_claim_id, cp.created_at as plan_created_at,
      cp.updated_at as plan_updated_at,
      cpi.id as item_id, cpi.inventory_item_id, cpi.quantity, cpi.section_name,
      cpi.final_price_ars, cpi.tags, cpi.ai_reason, cpi.sort_order,
      ii.sku, greatest(ii.quantity_on_hand - ii.quantity_reserved, 0)::integer as available_quantity,
      p.name as product_name, p.expansion as expansion_name, p.card_number,
      coalesce(p.image_url, '') as image_url, v.language, v.condition, v.finish
    from claim_plans cp
    left join claim_plan_items cpi on cpi.plan_id = cp.id and cpi.business_id = cp.business_id
    left join inventory_items ii on ii.id = cpi.inventory_item_id and ii.business_id = cp.business_id
    left join card_products p on p.id = ii.product_id and p.business_id = cp.business_id
    left join card_variants v on v.id = ii.variant_id and v.business_id = cp.business_id
    where cp.business_id = $1 and cp.status <> 'archived'
    order by case when cp.status = 'draft' then 0 else 1 end, cp.updated_at desc,
      cpi.sort_order, cpi.created_at
  `, [businessId]);
  const plans = new Map<string, ClaimPlan>();
  for (const row of rows.rows) {
    const id = String(row.plan_id || "");
    const plan = plans.get(id) || {
      id,
      name: String(row.plan_name || ""),
      status: String(row.plan_status || "draft") as ClaimPlan["status"],
      targetDate: row.target_date ? String(row.target_date).slice(0, 10) : "",
      aiPrompt: String(row.ai_prompt || ""),
      publishedClaimId: String(row.published_claim_id || ""),
      createdAt: String(row.plan_created_at || ""),
      updatedAt: String(row.plan_updated_at || ""),
      items: []
    };
    if (row.item_id) plan.items.push({
      id: String(row.item_id),
      planId: id,
      inventoryItemId: String(row.inventory_item_id || ""),
      sku: String(row.sku || ""),
      productName: String(row.product_name || ""),
      expansionName: String(row.expansion_name || ""),
      cardNumber: String(row.card_number || ""),
      imageUrl: String(row.image_url || ""),
      language: String(row.language || ""),
      condition: String(row.condition || ""),
      finish: String(row.finish || ""),
      availableQuantity: Number(row.available_quantity || 0),
      quantity: Number(row.quantity || 1),
      sectionName: String(row.section_name || ""),
      finalPriceArs: Number(row.final_price_ars || 0),
      tags: String(row.tags || ""),
      aiReason: String(row.ai_reason || ""),
      sortOrder: Number(row.sort_order || 0)
    });
    plans.set(id, plan);
  }
  return { plans: [...plans.values()] };
}

export async function createClaimPlan(
  db: PGlite,
  input: { name?: string; targetDate?: string },
  actor: AuthenticatedUser
): Promise<{ plans: ClaimPlan[] }> {
  const id = crypto.randomUUID();
  const name = String(input.name || "").trim() || `Proximo claim ${new Date().toLocaleDateString("es-AR")}`;
  await db.query(`
    insert into claim_plans (id, business_id, name, target_date, created_by)
    values ($1, $2, $3, nullif($4, '')::date, $5)
  `, [id, actor.businessId, name, String(input.targetDate || "").trim(), actor.id]);
  await writeAudit(db, actor, "claim_plan.create", "claim_plan", id, null, { name, targetDate: input.targetDate || "" });
  return listClaimPlans(db, actor.businessId);
}

export async function updateClaimPlan(
  db: PGlite,
  planId: string,
  input: { name?: string; targetDate?: string; aiPrompt?: string; status?: "draft" | "archived" },
  actor: AuthenticatedUser
): Promise<{ plans: ClaimPlan[] }> {
  const before = await db.query<Record<string, unknown>>("select * from claim_plans where id = $1 and business_id = $2 limit 1", [planId, actor.businessId]);
  if (!before.rows[0]) throw new Error("El borrador ya no existe.");
  if (String(before.rows[0].status) !== "draft") throw new Error("Solo se pueden editar borradores.");
  await db.query(`
    update claim_plans set
      name = case when $1::text is null then name else coalesce(nullif(trim($1), ''), name) end,
      target_date = case when $2::text is null then target_date else nullif($2, '')::date end,
      ai_prompt = case when $3::text is null then ai_prompt else $3 end,
      status = coalesce($4, status),
      updated_at = now()
    where id = $5 and business_id = $6
  `, [input.name === undefined ? null : input.name, input.targetDate === undefined ? null : input.targetDate, input.aiPrompt === undefined ? null : input.aiPrompt, input.status || null, planId, actor.businessId]);
  await writeAudit(db, actor, "claim_plan.update", "claim_plan", planId, before.rows[0], input);
  return listClaimPlans(db, actor.businessId);
}

export async function upsertClaimPlanItems(
  db: PGlite,
  planId: string,
  items: ClaimPlanItemInput[],
  actor: AuthenticatedUser
): Promise<{ plans: ClaimPlan[] }> {
  const plan = await db.query<{ status: string }>("select status from claim_plans where id = $1 and business_id = $2 limit 1", [planId, actor.businessId]);
  if (!plan.rows[0]) throw new Error("El borrador ya no existe.");
  if (plan.rows[0].status !== "draft") throw new Error("Solo se pueden editar borradores.");
  if (!items.length) throw new Error("Elegí al menos una carta.");
  const next = await db.query<{ next_order: number }>("select coalesce(max(sort_order), 0)::integer + 1 as next_order from claim_plan_items where plan_id = $1", [planId]);
  let sortOrder = Number(next.rows[0]?.next_order || 1);
  await inventoryTransaction(db, async (db) => {
    for (const input of items) {
      const inventoryItemId = String(input.inventoryItemId || "").trim();
      const quantity = Math.max(1, Math.floor(Number(input.quantity) || 1));
      const stock = await db.query<{ available_quantity: number; price_ars: number }>(`
        select greatest(ii.quantity_on_hand - ii.quantity_reserved, 0)::integer as available_quantity,
          coalesce(cp.price_ars, 0)::numeric as price_ars
        from inventory_items ii
        left join current_prices cp on cp.inventory_item_id = ii.id and cp.business_id = ii.business_id
        where ii.id = $1 and ii.business_id = $2 and ii.active = true
          and coalesce(ii.inventory_status, 'available') = 'available'
        limit 1
      `, [inventoryItemId, actor.businessId]);
      if (!stock.rows[0]) throw new Error("Una carta seleccionada ya no existe.");
      if (quantity > Number(stock.rows[0].available_quantity || 0)) throw new Error("La cantidad elegida supera el stock disponible.");
      const finalPriceArs = input.finalPriceArs === undefined
        ? Number(stock.rows[0].price_ars || 0)
        : Math.max(0, Number(input.finalPriceArs) || 0);
      await db.query(`
        insert into claim_plan_items (
          id, business_id, plan_id, inventory_item_id, quantity, section_name,
          final_price_ars, tags, ai_reason, sort_order
        ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        on conflict (plan_id, inventory_item_id) do update set
          quantity = excluded.quantity,
          section_name = excluded.section_name,
          final_price_ars = excluded.final_price_ars,
          tags = excluded.tags,
          ai_reason = excluded.ai_reason,
          updated_at = now()
      `, [crypto.randomUUID(), actor.businessId, planId, inventoryItemId, quantity, String(input.sectionName || "").trim(), finalPriceArs, String(input.tags || "").trim(), String(input.aiReason || "").trim(), sortOrder++]);
    }
    await db.query("update claim_plans set updated_at = now() where id = $1 and business_id = $2", [planId, actor.businessId]);
    await writeAudit(db, actor, "claim_plan.items.upsert", "claim_plan", planId, null, { items });
  });
  return listClaimPlans(db, actor.businessId);
}

export async function deleteClaimPlanItem(db: PGlite, planId: string, itemId: string, actor: AuthenticatedUser): Promise<{ plans: ClaimPlan[] }> {
  const deleted = await db.query<Record<string, unknown>>(`
    delete from claim_plan_items
    where id = $1 and plan_id = $2 and business_id = $3
      and exists (select 1 from claim_plans where id = $2 and business_id = $3 and status = 'draft')
    returning *
  `, [itemId, planId, actor.businessId]);
  if (!deleted.rows[0]) throw new Error("La carta ya no existe en el borrador.");
  await db.query("update claim_plans set updated_at = now() where id = $1 and business_id = $2", [planId, actor.businessId]);
  await writeAudit(db, actor, "claim_plan.item.delete", "claim_plan_item", itemId, deleted.rows[0], null);
  return listClaimPlans(db, actor.businessId);
}

export async function publishClaimPlan(db: PGlite, planId: string, actor: AuthenticatedUser): Promise<{ plans: ClaimPlan[]; workspace: ClaimsWorkspace }> {
  const existing = await db.query<{ id: string }>("select id from claim_sessions where business_id = $1 and status = 'open' limit 1", [actor.businessId]);
  if (existing.rows[0]) throw new Error("Ya hay un claim activo. Cerralo antes de publicar este borrador.");
  const plans = await listClaimPlans(db, actor.businessId);
  const plan = plans.plans.find((candidate) => candidate.id === planId);
  if (!plan || plan.status !== "draft") throw new Error("El borrador no está disponible.");
  if (!plan.items.length) throw new Error("Agregá al menos una carta antes de publicar.");
  const claimId = crypto.randomUUID();
  await inventoryTransaction(db, async (db) => {
    await db.query(`
      insert into claim_sessions (id, business_id, name, source_note, created_by)
      values ($1, $2, $3, $4, $5)
    `, [claimId, actor.businessId, plan.name, `Publicado desde plan ${plan.id}`, actor.id]);
    const sectionIds = new Map<string, string>();
    const sectionNames = [...new Set(plan.items.map((item) => item.sectionName.trim()).filter(Boolean))];
    for (let index = 0; index < sectionNames.length; index++) {
      const sectionId = crypto.randomUUID();
      sectionIds.set(sectionNames[index], sectionId);
      await db.query(`insert into claim_sections (id, business_id, claim_id, name, sort_order) values ($1, $2, $3, $4, $5)`, [sectionId, actor.businessId, claimId, sectionNames[index], index + 1]);
    }
    const usedPriceChartingIds = new Set<string>();
    for (let index = 0; index < plan.items.length; index++) {
      const item = plan.items[index];
      const source = await db.query<Record<string, unknown>>(`
        select ii.id, ii.sku, greatest(ii.quantity_on_hand - ii.quantity_reserved, 0)::integer as available_quantity,
          p.name, p.expansion, p.card_number, coalesce(p.image_url, '') as image_url,
          coalesce(cp.price_ars, 0)::numeric as price_ars,
          coalesce(ei.external_id, '') as pricecharting_id, coalesce(ei.external_url, '') as canonical_url,
          pce.loose_price_usd
        from inventory_items ii
        join card_products p on p.id = ii.product_id and p.business_id = ii.business_id
        left join current_prices cp on cp.inventory_item_id = ii.id and cp.business_id = ii.business_id
        left join external_sources es on es.name = 'pricecharting'
        left join external_identifiers ei on ei.source_id = es.id and ei.business_id = ii.business_id
          and ei.product_id = ii.product_id and (ei.variant_id is null or ei.variant_id = ii.variant_id)
        left join pricecharting_cache_entries pce on pce.pricecharting_id = ei.external_id
        where ii.id = $1 and ii.business_id = $2 and ii.active = true
          and coalesce(ii.inventory_status, 'available') = 'available'
        order by case when ei.variant_id = ii.variant_id then 0 else 1 end
        limit 1
      `, [item.inventoryItemId, actor.businessId]);
      const row = source.rows[0];
      if (!row) throw new Error(`${item.productName}: la carta ya no existe.`);
      if (item.quantity > Number(row.available_quantity || 0)) throw new Error(`${item.productName}: ya no hay ${item.quantity} unidad(es) disponibles.`);
      const externalId = String(row.pricecharting_id || "");
      const priceChartingId = externalId && !usedPriceChartingIds.has(externalId) ? externalId : `inventory:${item.inventoryItemId}`;
      usedPriceChartingIds.add(priceChartingId);
      await db.query(`
        insert into claim_cards (
          id, business_id, claim_id, section_id, pricecharting_id, canonical_url,
          product_name, expansion_name, card_number, image_url, pc_price_usd,
          suggested_ars, final_price_ars, quantity, tags, sort_order,
          inventory_item_id, stocked_quantity, stock_origin
        ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, 0, 'existing')
      `, [crypto.randomUUID(), actor.businessId, claimId, sectionIds.get(item.sectionName) || null, priceChartingId, String(row.canonical_url || ""), String(row.name || ""), String(row.expansion || ""), String(row.card_number || ""), String(row.image_url || ""), optionalNumber(row.loose_price_usd) ?? null, Number(row.price_ars || 0), item.finalPriceArs || Number(row.price_ars || 0), item.quantity, item.tags, index + 1, item.inventoryItemId]);
    }
    await db.query("update claim_plans set status = 'published', published_claim_id = $1, updated_at = now() where id = $2 and business_id = $3", [claimId, planId, actor.businessId]);
    await writeAudit(db, actor, "claim_plan.publish", "claim_plan", planId, plan, { claimId });
  });
  return { plans: (await listClaimPlans(db, actor.businessId)).plans, workspace: await listClaimsWorkspace(db, actor.businessId) };
}

export async function listClaimsWorkspace(db: PGlite, businessId = demoBusinessId): Promise<ClaimsWorkspace> {
  const active = await db.query<Record<string, unknown>>(`
    select id, name, status, source_note, payment_due_at, created_at, closed_at, closed_sale_ids
    from claim_sessions
    where business_id = $1 and status = 'open'
    order by created_at desc
    limit 1
  `, [businessId]);
  const activeClaim = active.rows[0] ? toClaimSession(active.rows[0]) : null;
  const sections = activeClaim ? await listClaimSections(db, activeClaim.id, businessId) : [];
  const cards = activeClaim ? await listClaimCards(db, activeClaim.id, businessId) : [];
  const frees = activeClaim ? await listClaimFrees(db, activeClaim.id, businessId) : [];
  const historyRows = await db.query<Record<string, unknown>>(`
    select cs.id, cs.name, cs.status, cs.source_note, cs.payment_due_at, cs.created_at, cs.closed_at, cs.closed_sale_ids,
      coalesce(sum(si.quantity) filter (where coalesce(si.price_currency, 'ARS') <> 'FREE'), 0)::integer as cards,
      count(distinct nullif(s.customer_name, ''))::integer as buyers,
      coalesce(sum(si.line_total_ars), 0)::numeric as total_ars,
      coalesce(sum(si.line_total_usd), 0)::numeric as total_usd
    from claim_sessions cs
    left join lateral jsonb_array_elements_text(coalesce(cs.closed_sale_ids, '[]'::jsonb)) sale_ids(id) on true
    left join sales s on s.id::text = sale_ids.id and s.business_id = cs.business_id
    left join sale_items si on si.sale_id = s.id and si.business_id = cs.business_id
    where cs.business_id = $1 and cs.status <> 'open'
    group by cs.id
    order by cs.closed_at desc nulls last, cs.created_at desc
  `, [businessId]);
  return {
    activeClaim,
    sections,
    cards,
    frees,
    history: historyRows.rows.map((row) => ({
      ...toClaimSession(row),
      cards: Number(row.cards || 0),
      buyers: Number(row.buyers || 0),
      totalArs: Number(row.total_ars || 0),
      totalUsd: Number(row.total_usd || 0)
    })),
    summary: summarizeClaim(cards, frees)
  };
}

// Read-only export: never expires orders, synchronizes stock, or alters a claim.
export async function getClosedClaimExport(db: PGlite, claimId: string, actor: AuthenticatedUser): Promise<ClosedClaimExport> {
  if (!actor.roles?.includes("admin")) throw Object.assign(new Error("Se requiere rol administrador."), { statusCode: 403 });
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(claimId)) {
    throw Object.assign(new Error("El claim elegido no es valido."), { statusCode: 400 });
  }
  const result = await db.query<Record<string, unknown>>(
    "select * from claim_sessions where id = $1 and business_id = $2 and status = 'closed'", [claimId, actor.businessId]);
  if (!result.rows[0]) throw Object.assign(new Error("No se encontro el claim cerrado."), { statusCode: 404 });
  const claim = toClaimSession(result.rows[0]);
  // Closing already stores a complete immutable workspace in the audit record.
  // Pending orders and even old card rows can be edited later: neither is a closure snapshot.
  const audit = await db.query<{ before_data: ClaimsWorkspace | string }>(
    "select before_data from audit_log where business_id = $1 and action = 'claim.close' and entity_type = 'claim' and entity_id = $2 order by created_at limit 1",
    [actor.businessId, claimId]);
  const raw = audit.rows[0]?.before_data;
  const snapshot: ClaimsWorkspace | undefined = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!snapshot || snapshot.activeClaim?.id !== claimId || !Array.isArray(snapshot.cards) || !Array.isArray(snapshot.frees)) {
    throw Object.assign(new Error("Este claim no conserva el detalle del cierre para generar las descargas."), { statusCode: 409 });
  }
  const cards = snapshot.cards;
  const currentImages = new Map((await listClaimCards(db, claimId, actor.businessId)).map(card => [card.id, card.imageUrl]));
  const leftovers = cards.filter(card => card.status !== "ignored").flatMap(card => {
    const assigned = allocateClaimBuyerUnits(card.buyer, card.quantity).reduce((sum, item) => sum + item.quantity, 0);
    const quantity = Math.max(0, card.quantity - assigned);
    return quantity ? [{ id: card.id, productName: card.productName, expansionName: card.expansionName,
      cardNumber: card.cardNumber, imageUrl: card.imageUrl || currentImages.get(card.id) || "", quantity,
      finalPriceArs: card.finalPriceArs, finalPriceUsd: card.finalPriceUsd }] : [];
  });
  const plan = buildClaimOrderPlan(snapshot);
  const buyers: ClosedClaimExport["buyers"] = plan.buyers.map(buyer => ({
    buyer: buyer.buyer, units: buyer.units, totalArs: Math.round(buyer.totalArs * 100) / 100, totalUsd: Math.round(buyer.totalUsd * 100) / 100,
    lines: buyer.lines.map(line => ({ name: line.kind === "card"
      ? formatClaimLabelCard(line.card.productName, line.card.expansionName, line.card.cardNumber)
      : formatClaimLabelCard(line.free.finalName, line.free.expansionName), quantity: line.quantity,
      unitPriceArs: line.unitPriceArs, unitPriceUsd: line.unitPriceUsd,
      totalArs: line.lineTotalArs, totalUsd: line.lineTotalUsd, free: line.kind === "free" }))
  }));
  return { claim: { id: claim.id, name: snapshot.activeClaim.name, closedAt: claim.closedAt || "" }, leftovers,
    buyers: buyers.sort((a, b) => a.buyer.localeCompare(b.buyer, "es")) };
}

export async function createClaimSession(db: PGlite, input: ClaimCreateInput, actor: AuthenticatedUser): Promise<ClaimsWorkspace> {
  const existing = await db.query<{ id: string }>("select id from claim_sessions where business_id = $1 and status = 'open' limit 1", [actor.businessId]);
  if (existing.rows[0]) throw new Error("Ya hay un claim activo. Cerralo o resetealo antes de crear otro.");
  const claimId = crypto.randomUUID();
  const name = input.name?.trim() || buildClaimName();
  await db.query(`
      insert into claim_sessions (id, business_id, name, source_note, payment_due_at, created_by)
    values ($1, $2, $3, $4, nullif($5, '')::date, $6)
  `, [claimId, actor.businessId, name, input.sourceNote?.trim() || "", resolvePaymentDueAt(input.paymentDueAt), actor.id]);
  await writeAudit(db, actor, "claim.create", "claim", claimId, null, { name, sourceNote: input.sourceNote || "" });
  return listClaimsWorkspace(db, actor.businessId);
}

export async function updateActiveClaimSettings(db: PGlite, input: { paymentDueAt?: string }, actor: AuthenticatedUser): Promise<ClaimsWorkspace> {
  const claim = (await listClaimsWorkspace(db, actor.businessId)).activeClaim;
  if (!claim) throw new Error("No hay un claim activo.");
  await db.query("update claim_sessions set payment_due_at = case when $1::text is null then payment_due_at else nullif($1, '')::date end, updated_at = now() where id = $2 and business_id = $3", [input.paymentDueAt === undefined ? null : String(input.paymentDueAt || "").trim(), claim.id, actor.businessId]);
  await writeAudit(db, actor, "claim.settings.update", "claim", claim.id, claim, input);
  return listClaimsWorkspace(db, actor.businessId);
}

export async function createClaimSection(db: PGlite, input: { name: string }, actor: AuthenticatedUser): Promise<ClaimsWorkspace> {
  const claim = (await listClaimsWorkspace(db, actor.businessId)).activeClaim;
  if (!claim) throw new Error("No hay un claim activo.");
  const name = String(input.name || "").trim();
  if (!name) throw new Error("La seccion necesita nombre.");
  const next = await db.query<{ next_order: number }>("select coalesce(max(sort_order), 0)::integer + 1 as next_order from claim_sections where claim_id = $1", [claim.id]);
  const sectionId = crypto.randomUUID();
  await db.query(`
    insert into claim_sections (id, business_id, claim_id, name, sort_order)
    values ($1, $2, $3, $4, $5)
    on conflict (claim_id, name) do update set updated_at = now()
  `, [sectionId, actor.businessId, claim.id, name, Number(next.rows[0]?.next_order || 1)]);
  await writeAudit(db, actor, "claim.section.create", "claim", claim.id, null, { name });
  return listClaimsWorkspace(db, actor.businessId);
}

export async function updateClaimSection(db: PGlite, sectionId: string, input: { name?: string; direction?: "up" | "down" }, actor: AuthenticatedUser): Promise<ClaimsWorkspace> {
  const section = await db.query<Record<string, unknown>>("select * from claim_sections where id = $1 and business_id = $2 limit 1", [sectionId, actor.businessId]);
  const current = section.rows[0];
  if (!current) throw new Error("La seccion no existe.");
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new Error("La seccion necesita nombre.");
    await db.query("update claim_sections set name = $1, updated_at = now() where id = $2 and business_id = $3", [name, sectionId, actor.businessId]);
  }
  if (input.direction === "up" || input.direction === "down") {
    const claimId = String(current.claim_id || "");
    const sortOrder = Number(current.sort_order || 0);
    const other = await db.query<Record<string, unknown>>(`
      select id, sort_order
      from claim_sections
      where claim_id = $1 and business_id = $2 and sort_order ${input.direction === "up" ? "<" : ">"} $3
      order by sort_order ${input.direction === "up" ? "desc" : "asc"}
      limit 1
    `, [claimId, actor.businessId, sortOrder]);
    if (other.rows[0]) {
      await inventoryTransaction(db, async (db) => {
        await db.query("update claim_sections set sort_order = $1, updated_at = now() where id = $2", [Number(other.rows[0].sort_order || 0), sectionId]);
        await db.query("update claim_sections set sort_order = $1, updated_at = now() where id = $2", [sortOrder, String(other.rows[0].id)]);
      });
    }
  }
  await writeAudit(db, actor, "claim.section.update", "claim_section", sectionId, current, input);
  return listClaimsWorkspace(db, actor.businessId);
}

export async function deleteClaimSection(db: PGlite, sectionId: string, actor: AuthenticatedUser): Promise<ClaimsWorkspace> {
  const section = await db.query<Record<string, unknown>>("select * from claim_sections where id = $1 and business_id = $2 limit 1", [sectionId, actor.businessId]);
  const current = section.rows[0];
  if (!current) throw new Error("La seccion no existe.");
  await db.query("delete from claim_sections where id = $1 and business_id = $2", [sectionId, actor.businessId]);
  await writeAudit(db, actor, "claim.section.delete", "claim_section", sectionId, current, null);
  return listClaimsWorkspace(db, actor.businessId);
}

export async function addPriceChartingCardsToClaim(
  db: PGlite,
  priceChartingIds: string[],
  actor: AuthenticatedUser,
  sectionId = "",
  cards: Array<{ priceChartingId: string; quantity?: number }> = []
): Promise<ClaimsWorkspace> {
  const claim = (await listClaimsWorkspace(db, actor.businessId)).activeClaim;
  if (!claim) throw new Error("No hay un claim activo.");
  const targetSectionId = await normalizeClaimSectionId(db, claim.id, actor.businessId, sectionId);
  const quantityById = new Map<string, number>();
  for (const card of cards || []) {
    const id = String(card?.priceChartingId || "").trim();
    if (!id) continue;
    const quantity = Math.max(1, Math.floor(Number(card.quantity) || 1));
    quantityById.set(id, (quantityById.get(id) || 0) + quantity);
  }
  const ids = [...new Set([
    ...(priceChartingIds || []).map((id) => String(id || "").trim()).filter(Boolean),
    ...quantityById.keys()
  ])];
  if (!ids.length) throw new Error("Elegí al menos una carta de PriceCharting.");
  const orderStart = await db.query<{ next_order: number }>("select coalesce(max(sort_order), 0)::integer + 1 as next_order from claim_cards where claim_id = $1", [claim.id]);
  let nextOrder = Number(orderStart.rows[0]?.next_order || 1);
  if (!Number.isFinite(nextOrder)) nextOrder = 1;
  const touchedCardIds: string[] = [];
  await inventoryTransaction(db, async (db) => {
    for (const id of ids) {
      const entry = await db.query<Record<string, unknown>>(`
        select pce.pricecharting_id, pce.canonical_url, pce.product_name, pce.expansion_name, pce.card_number,
          pce.loose_price_usd,
          coalesce(
            nullif(case when pic.public_url like 'http://%' or pic.public_url like 'https://%' then pic.public_url else '' end, ''),
            nullif(case when pic.source_image_url like 'http://%' or pic.source_image_url like 'https://%' then pic.source_image_url else '' end, ''),
            nullif(case when pce.image_url like 'http://%' or pce.image_url like 'https://%' then pce.image_url else '' end, ''),
            ''
          ) as image_url
        from pricecharting_cache_entries pce
        left join pricecharting_image_cache pic using (pricecharting_id)
        where pce.pricecharting_id = $1
        limit 1
      `, [id]);
      const row = entry.rows[0];
      if (!row) throw new Error(`PriceCharting ID ${id} no existe en el cache local.`);
      const pcUsd = optionalNumber(row.loose_price_usd);
      const suggested = suggestClaimPriceArs(pcUsd);
      const saved = await db.query<{ id: string }>(`
        insert into claim_cards (
          id, business_id, claim_id, section_id, pricecharting_id, canonical_url, product_name,
          expansion_name, card_number, image_url, pc_price_usd, suggested_ars, quantity, sort_order
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        on conflict (claim_id, pricecharting_id) do update set
          section_id = excluded.section_id,
          canonical_url = excluded.canonical_url,
          product_name = excluded.product_name,
          expansion_name = excluded.expansion_name,
          card_number = excluded.card_number,
          image_url = excluded.image_url,
          pc_price_usd = excluded.pc_price_usd,
          suggested_ars = excluded.suggested_ars,
          quantity = case when $15 then excluded.quantity else claim_cards.quantity end,
          updated_at = now()
        returning id
      `, [
        crypto.randomUUID(),
        actor.businessId,
        claim.id,
        targetSectionId || null,
        String(row.pricecharting_id),
        String(row.canonical_url || ""),
        String(row.product_name || ""),
        String(row.expansion_name || ""),
        String(row.card_number || ""),
        String(row.image_url || ""),
        pcUsd ?? null,
        suggested,
        quantityById.get(id) || 1,
        nextOrder++,
        quantityById.has(id)
      ]);
      if (saved.rows[0]?.id) touchedCardIds.push(String(saved.rows[0].id));
    }
    for (const cardId of touchedCardIds) await syncClaimCardStock(db, cardId, actor);
    await writeAudit(db, actor, "claim.cards.add", "claim", claim.id, null, { priceChartingIds: ids, cards, sectionId: targetSectionId });
  });
  return listClaimsWorkspace(db, actor.businessId);
}

export async function refreshActiveClaimPricesFromPriceCharting(db: PGlite, actor: AuthenticatedUser): Promise<ClaimPriceRefreshResult> {
  const claim = (await listClaimsWorkspace(db, actor.businessId)).activeClaim;
  if (!claim) throw new Error("No hay un claim activo.");
  const rows = await db.query<Record<string, unknown>>(`
    select cc.id, cc.pricecharting_id, cc.pc_price_usd, cc.suggested_ars, pce.loose_price_usd
    from claim_cards cc
    left join pricecharting_cache_entries pce on pce.pricecharting_id = cc.pricecharting_id
    where cc.claim_id = $1 and cc.business_id = $2
    order by cc.sort_order, cc.created_at
  `, [claim.id, actor.businessId]);

  let updated = 0;
  let unchanged = 0;
  let missing = 0;
  await inventoryTransaction(db, async (db) => {
    for (const row of rows.rows) {
      if (row.loose_price_usd === null || row.loose_price_usd === undefined) {
        missing++;
        continue;
      }
      const pcUsd = optionalNumber(row.loose_price_usd) ?? null;
      const suggested = suggestClaimPriceArs(pcUsd);
      const currentUsd = optionalNumber(row.pc_price_usd) ?? null;
      const currentSuggested = Math.round(Number(row.suggested_ars || 0));
      if (currentUsd === pcUsd && currentSuggested === suggested) {
        unchanged++;
        continue;
      }
      await db.query(`
        update claim_cards
        set pc_price_usd = $1,
            suggested_ars = $2
        where id = $3 and business_id = $4
      `, [pcUsd, suggested, String(row.id), actor.businessId]);
      updated++;
    }
    await writeAudit(db, actor, "claim.prices.refresh", "claim", claim.id, null, { updated, unchanged, missing });
  });

  return {
    workspace: await listClaimsWorkspace(db, actor.businessId),
    updated,
    unchanged,
    missing
  };
}

export async function updateClaimCard(db: PGlite, cardId: string, input: ClaimCardPatchInput, actor: AuthenticatedUser): Promise<ClaimsWorkspace & { stockRefreshRequired: boolean }> {
  const before = await db.query<Record<string, unknown>>("select * from claim_cards where id = $1 and business_id = $2 limit 1", [cardId, actor.businessId]);
  if (!before.rows[0]) throw new Error("La carta ya no existe en el claim activo.");
  const sectionId = input.sectionId === undefined
    ? undefined
    : await normalizeClaimSectionId(db, String(before.rows[0].claim_id || ""), actor.businessId, input.sectionId);
  let stockRefreshRequired = input.quantity !== undefined || input.imageUrl !== undefined;
  await db.transaction(async (tx) => {
    const connection = tx as unknown as PGlite;
    // Metadata edits can still repair legacy stock; observe that effect before skipping a refresh.
    const stockBefore = !stockRefreshRequired && before.rows[0].inventory_item_id
      ? (await connection.query<{ id: string; quantity_on_hand: number; quantity_reserved: number }>(
        "select id, quantity_on_hand, quantity_reserved from inventory_items where id = $1 and business_id = $2",
        [before.rows[0].inventory_item_id, actor.businessId]
      )).rows[0] : null;
    await connection.query(`
      update claim_cards set
        section_id = case when $1::text is null then section_id else nullif($1, '')::uuid end,
        final_price_ars = coalesce($2, final_price_ars),
        final_price_usd = coalesce($3, final_price_usd),
        final_name = coalesce($4, final_name),
        image_url = coalesce($5, image_url),
        buyer = coalesce($6, buyer),
        quantity = coalesce($7, quantity),
        tags = coalesce($8, tags),
        status = coalesce($9, status),
        updated_at = now()
      where id = $10 and business_id = $11
    `, [
      input.sectionId === undefined ? null : sectionId,
      input.finalPriceArs === undefined ? null : Math.max(0, Number(input.finalPriceArs) || 0),
      input.finalPriceUsd === undefined ? null : Math.max(0, Number(input.finalPriceUsd) || 0),
      input.finalName === undefined ? null : input.finalName.trim(),
      input.imageUrl === undefined ? null : input.imageUrl.trim(),
      input.buyer === undefined ? null : input.buyer.trim(),
      input.quantity === undefined ? null : Math.max(1, Math.floor(Number(input.quantity) || 1)),
      input.tags === undefined ? null : input.tags.trim(),
      input.status === undefined ? null : input.status,
      cardId,
      actor.businessId
    ]);
    const inventoryItemId = await syncClaimCardStock(connection, cardId, actor);
    if (!stockRefreshRequired) {
      const stockAfter = (await connection.query<{ id: string; quantity_on_hand: number; quantity_reserved: number }>(
        "select id, quantity_on_hand, quantity_reserved from inventory_items where id = $1 and business_id = $2",
        [inventoryItemId, actor.businessId]
      )).rows[0];
      stockRefreshRequired = stockBefore?.id !== stockAfter?.id
        || Number(stockBefore?.quantity_on_hand) !== Number(stockAfter?.quantity_on_hand)
        || Number(stockBefore?.quantity_reserved) !== Number(stockAfter?.quantity_reserved);
    }
    if (input.imageUrl !== undefined) {
      const imageUrl = input.imageUrl.trim();
      await connection.query(`
        update card_products cp
        set image_url = $1,
            updated_at = now()
        from external_identifiers ei
        join external_sources es on es.id = ei.source_id
        where cp.id = ei.product_id
          and cp.business_id = $2
          and ei.business_id = $2
          and es.name = 'pricecharting'
          and ei.external_id = (select pricecharting_id from claim_cards where id = $3 and business_id = $2)
      `, [imageUrl, actor.businessId, cardId]);
    }
    if (stockRefreshRequired) {
      await connection.query("update stock_read_snapshots set refreshed_at = '1970-01-01'::timestamptz, refresh_started_at=null where business_id = $1", [actor.businessId]);
    }
    await writeAudit(connection, actor, "claim.card.update", "claim_card", cardId, before.rows[0], input);
  });
  return { ...await listClaimsWorkspace(db, actor.businessId), stockRefreshRequired };
}

export async function deleteClaimCard(db: PGlite, cardId: string, actor: AuthenticatedUser): Promise<ClaimsWorkspace> {
  const before = await db.query<Record<string, unknown>>(`
    select cc.*
    from claim_cards cc
    join claim_sessions cs on cs.id = cc.claim_id
    where cc.id = $1 and cc.business_id = $2 and cs.status = 'open'
    limit 1
  `, [cardId, actor.businessId]);
  if (!before.rows[0]) throw new Error("La carta ya no existe en el claim activo.");
  await inventoryTransaction(db, async (db) => {
    await syncClaimCardStock(db, cardId, actor);
    await db.query("delete from claim_cards where id = $1 and business_id = $2", [cardId, actor.businessId]);
    await writeAudit(db, actor, "claim.card.delete", "claim_card", cardId, before.rows[0], null);
  });
  return listClaimsWorkspace(db, actor.businessId);
}

export async function addClaimFree(db: PGlite, input: ClaimFreeInput, actor: AuthenticatedUser): Promise<ClaimsWorkspace> {
  const claim = (await listClaimsWorkspace(db, actor.businessId)).activeClaim;
  if (!claim) throw new Error("No hay un claim activo.");
  if (!input.finalName?.trim()) throw new Error("El free necesita nombre.");
  if (!input.buyer?.trim()) throw new Error("El free necesita comprador.");
  const quantity = Math.max(1, Number(input.quantity) || 1);
  const freeId = crypto.randomUUID();
  await db.query(`
    insert into claim_frees (
      id, business_id, claim_id, buyer, final_name, product_name,
      expansion_name, quantity, pricecharting_id, canonical_url, tags, notes
    )
    values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
  `, [
    freeId,
    actor.businessId,
    claim.id,
    input.buyer.trim(),
    input.finalName.trim(),
    input.productName?.trim() || "",
    input.expansionName?.trim() || "",
    quantity,
    input.priceChartingId?.trim() || "",
    input.canonicalUrl?.trim() || "",
    input.tags?.trim() || "",
    input.notes?.trim() || ""
  ]);
  await writeAudit(db, actor, "claim.free.add", "claim_free", freeId, null, input);
  return listClaimsWorkspace(db, actor.businessId);
}

export async function closeActiveClaim(db: PGlite, actor: AuthenticatedUser, expectedClaimId?: string): Promise<ClaimsWorkspace> {
  const claimId = expectedClaimId ?? (await listClaimsWorkspace(db, actor.businessId)).activeClaim?.id;
  if (!claimId) throw new Error("No hay un claim activo.");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(claimId)) throw new Error("El claim elegido no es valido.");
  await inventoryTransaction(db, async (connection) => {
    const lockedClaim = await connection.query<{ status: string }>(`
      select status
      from claim_sessions
      where id = $1 and business_id = $2
      for update
    `, [claimId, actor.businessId]);
    // A lost HTTP response can be retried for this exact claim, never its successor.
    if (expectedClaimId && lockedClaim.rows[0]?.status === "closed") return;
    if (lockedClaim.rows[0]?.status !== "open") {
      throw new Error("El claim ya fue cerrado. Actualiza la vista para ver las ordenes.");
    }
    await connection.query("select id from claim_cards where claim_id = $1 and business_id = $2 order by id for update", [claimId, actor.businessId]);
    await connection.query("select id from claim_frees where claim_id = $1 and business_id = $2 order by id for update", [claimId, actor.businessId]);
    const workspace = await listClaimsWorkspace(connection, actor.businessId);
    const claim = workspace.activeClaim;
    if (claim?.id !== claimId) throw new Error("El claim activo cambio. Actualiza la vista antes de cerrar.");
    const orderPlan = buildClaimOrderPlan(workspace);
    const inventoryByCard = await prepareClaimCloseInventory(connection, workspace.cards, actor);
    const inventoryIds = [...new Set(inventoryByCard.values())].sort();
    const inventoryRows = await connection.query<{ id: string; quantity_on_hand: number; quantity_reserved: number }>(`
      select id, quantity_on_hand, quantity_reserved from inventory_items
      where business_id = $1 and id = any($2::uuid[]) order by id for update
    `, [actor.businessId, inventoryIds]);
    const inventory = new Map(inventoryRows.rows.map(row => [String(row.id), { onHand: Number(row.quantity_on_hand), reserved: Number(row.quantity_reserved) }]));
    const sales: unknown[][] = [], items: unknown[][] = [], reservations: unknown[][] = [], movements: unknown[][] = [];
    const reservedInventoryIds = new Set<string>();
    const saleIds: string[] = [];
    for (const buyerOrder of orderPlan.buyers) {
      const saleId = crypto.randomUUID();
      saleIds.push(saleId);
      sales.push([saleId, actor.businessId, buyerOrder.buyer, "reservation", "pending", "claim", buyerOrder.totalArs, buyerOrder.totalUsd, resolvePaymentDueAt(claim.paymentDueAt) || null, actor.id]);
      let lineIndex = 1;
      for (const line of buyerOrder.lines.filter((item): item is ClaimOrderPlanCardLine => item.kind === "card")) {
        const inventoryItemId = inventoryByCard.get(line.claimCardId);
        const stock = inventoryItemId ? inventory.get(inventoryItemId) : undefined;
        if (!inventoryItemId || !stock) throw new Error(`No se pudo preparar stock para ${line.productName}.`);
        reservedInventoryIds.add(inventoryItemId);
        const addedQuantity = Math.max(0, line.quantity - (stock.onHand - stock.reserved));
        stock.onHand += addedQuantity;
        stock.reserved += line.quantity;
        if (addedQuantity > 0) movements.push([
          crypto.randomUUID(), actor.businessId, inventoryItemId, "claim_stock_in", addedQuantity, "claim", claim.id,
          `claim-close-stock-${claim.id}-${line.claimCardId}-${saleId}`, `Ingreso automatico al cerrar claim por faltante: ${line.productName}`, actor.id
        ]);
        reservations.push([crypto.randomUUID(), actor.businessId, inventoryItemId, line.quantity, "active", "claim", saleId, `claim-reservation-${claim.id}-${line.claimCardId}-${saleId}`]);
        movements.push([crypto.randomUUID(), actor.businessId, inventoryItemId, "reservation", 0, "sale", saleId, `movement-claim-reservation-${claim.id}-${line.claimCardId}-${saleId}`, `Reserva claim para ${buyerOrder.buyer}`, actor.id]);
        const priceCurrency = line.unitPriceUsd > 0 && line.unitPriceArs <= 0 ? "USD" : "ARS";
        items.push([
          crypto.randomUUID(),
          actor.businessId,
          saleId,
          inventoryItemId,
          line.quantity,
          line.unitPriceArs,
          line.unitPriceUsd,
          line.lineTotalArs,
          line.lineTotalUsd,
          priceCurrency,
          line.displayName,
          line.priceChartingId ? `PKM-PC-${line.priceChartingId}` : "",
          `claim:${claim.id}:${line.claimCardId}:${lineIndex++}`
        ]);
      }
      for (const line of buyerOrder.lines.filter((item): item is ClaimOrderPlanFreeLine => item.kind === "free")) {
        items.push([
          crypto.randomUUID(),
          actor.businessId,
          saleId,
          null,
          line.quantity,
          0, 0, 0, 0, "FREE",
          line.displayName,
          line.priceChartingId ? `PKM-PC-${line.priceChartingId}` : "",
          `claim:${claim.id}:free:${line.claimFreeId}`
        ]);
      }
    }
    const updates = [...inventory.entries()].filter(([id]) => reservedInventoryIds.has(id)).map(([id, stock]) => ({ id, on_hand: stock.onHand, reserved: stock.reserved }));
    await connection.query(`
      update inventory_items item set quantity_on_hand = source.on_hand, quantity_reserved = source.reserved, updated_at = now()
      from jsonb_to_recordset($1::jsonb) as source(id uuid, on_hand integer, reserved integer)
      where item.id = source.id and item.business_id = $2
    `, [JSON.stringify(updates), actor.businessId]);
    await insertClaimCloseRows(connection, "sales", sales);
    await insertClaimCloseRows(connection, "sale_items", items);
    await insertClaimCloseRows(connection, "reservations", reservations);
    await insertClaimCloseRows(connection, "inventory_movements", movements);
    await connection.query("update claim_cards set status = 'sold', updated_at = now() where claim_id = $1 and business_id = $2 and nullif(buyer, '') is not null and status <> 'ignored'", [claim.id, actor.businessId]);
    await connection.query("update claim_sessions set status = 'closed', closed_at = now(), updated_at = now(), closed_sale_ids = $1::jsonb where id = $2 and business_id = $3", [JSON.stringify(saleIds), claim.id, actor.businessId]);
    await writeAudit(connection, actor, "claim.close", "claim", claim.id, workspace, { saleIds });
  });
  return listClaimsWorkspace(db, actor.businessId);
}

const claimCloseColumns = {
  sales: "id, business_id, customer_name, sale_type, status, channel, total_ars, total_usd, payment_due_at, created_by",
  sale_items: "id, business_id, sale_id, inventory_item_id, quantity, unit_price_ars, unit_price_usd, line_total_ars, line_total_usd, price_currency, display_name, sku_snapshot, source_reference",
  reservations: "id, business_id, inventory_item_id, quantity, status, channel, external_cart_id, idempotency_key",
  inventory_movements: "id, business_id, inventory_item_id, movement_type, quantity_delta, reference_type, reference_id, idempotency_key, note, created_by"
} as const;

async function insertClaimCloseRows(db: PGlite, table: keyof typeof claimCloseColumns, rows: unknown[][]): Promise<void> {
  for (let offset = 0; offset < rows.length; offset += 200) {
    const batch = rows.slice(offset, offset + 200);
    const params: unknown[] = [];
    const values = batch.map(row => `(${row.map(value => { params.push(value); return `$${params.length}`; }).join(",")})`);
    await db.query(`insert into ${table} (${claimCloseColumns[table]}) values ${values.join(",")}`, params);
  }
}

async function prepareClaimCloseInventory(db: PGlite, cards: ClaimCard[], actor: AuthenticatedUser): Promise<Map<string, string>> {
  const states = await db.query<{ id: string; inventory_item_id: string | null; stock_origin: string; quantity: number; stocked_quantity: number; item_exists: boolean; created_here: boolean }>(`
    select cc.id, cc.inventory_item_id, cc.stock_origin, cc.quantity, cc.stocked_quantity,
      ii.id is not null as item_exists,
      exists (select 1 from audit_log a where a.business_id = cc.business_id
        and a.action = 'inventory.create_from_claim' and a.entity_type = 'inventory_item'
        and a.entity_id = cc.inventory_item_id::text and a.after_data->>'claimCardId' = cc.id::text) as created_here
    from claim_cards cc left join inventory_items ii on ii.id = cc.inventory_item_id and ii.business_id = cc.business_id
    where cc.business_id = $1 and cc.id = any($2::uuid[])
  `, [actor.businessId, cards.map(card => card.id)]);
  const byId = new Map(states.rows.map(row => [String(row.id), row]));
  const result = new Map<string, string>();
  for (const card of cards) {
    const state = byId.get(card.id);
    if (state?.inventory_item_id && state.stock_origin === "existing" && !state.item_exists) throw new Error(`${card.productName}: la carta vinculada ya no existe en stock.`);
    // Already-synced cards need no catalog/whole-stock reads or per-card writes.
    if (state?.inventory_item_id && state.item_exists && (state.stock_origin === "existing"
      || (state.created_here && Number(state.quantity) === Number(state.stocked_quantity)))) {
      result.set(card.id, String(state.inventory_item_id));
    } else {
      result.set(card.id, await syncClaimCardStock(db, card.id, actor, card));
    }
  }
  return result;
}

export async function previewActiveClaimOrders(db: PGlite, actor: AuthenticatedUser): Promise<ClaimOrderPreview> {
  const workspace = await listClaimsWorkspace(db, actor.businessId);
  return toClaimOrderPreview(buildClaimOrderPlan(workspace));
}

export async function reconcileActiveClaimStock(
  db: PGlite,
  actor: AuthenticatedUser
): Promise<{ workspace: ClaimsWorkspace; checkedCards: number; correctedCards: number; correctedUnits: number }> {
  const workspace = await listClaimsWorkspace(db, actor.businessId);
  const claim = workspace.activeClaim;
  if (!claim) throw new Error("No hay un claim activo.");
  return inventoryTransaction(db, async (db) => {
    const repairable = await db.query<{
      id: string;
      inventory_item_id: string;
      product_name: string;
      stocked_quantity: number;
      quantity_on_hand: number;
      quantity_reserved: number;
    }>(`
      select cc.id, cc.inventory_item_id, cc.product_name, cc.stocked_quantity,
        ii.quantity_on_hand, ii.quantity_reserved
      from claim_cards cc
      join inventory_items ii on ii.id = cc.inventory_item_id and ii.business_id = cc.business_id
      where cc.claim_id = $1
        and cc.business_id = $2
        and cc.stock_origin = 'claim_added'
        and cc.stocked_quantity > 0
        and not exists (
          select 1
          from audit_log a
          where a.business_id = cc.business_id
            and a.action = 'inventory.create_from_claim'
            and a.entity_type = 'inventory_item'
            and a.entity_id = cc.inventory_item_id::text
            and coalesce(a.after_data->>'claimCardId', '') = cc.id::text
        )
      for update of cc, ii
    `, [claim.id, actor.businessId]);
    const corrections = repairable.rows.map((row) => ({
      cardId: String(row.id),
      inventoryItemId: String(row.inventory_item_id),
      productName: String(row.product_name || "Carta"),
      units: Math.min(
        Math.max(0, Math.floor(Number(row.stocked_quantity) || 0)),
        Math.max(0, Math.floor(Number(row.quantity_on_hand) || 0) - Math.floor(Number(row.quantity_reserved) || 0))
      )
    }));
    const unitsByInventory = new Map<string, number>();
    for (const correction of corrections) {
      unitsByInventory.set(
        correction.inventoryItemId,
        (unitsByInventory.get(correction.inventoryItemId) || 0) + correction.units
      );
    }
    if (unitsByInventory.size) {
      const params: unknown[] = [];
      const values = [...unitsByInventory.entries()].map(([inventoryItemId, units], index) => {
        params.push(inventoryItemId, units);
        return `($${index * 2 + 1}::uuid, $${index * 2 + 2}::integer)`;
      });
      params.push(actor.businessId);
      await db.query(`
        with fixes(inventory_item_id, units) as (values ${values.join(",")})
        update inventory_items ii
        set quantity_on_hand = greatest(ii.quantity_reserved, ii.quantity_on_hand - fixes.units),
            updated_at = now()
        from fixes
        where ii.id = fixes.inventory_item_id and ii.business_id = $${params.length}
      `, params);
    }
    const movementCorrections = corrections.filter((correction) => correction.units > 0);
    if (movementCorrections.length) {
      const params: unknown[] = [];
      const values = movementCorrections.map((correction, index) => {
        const offset = index * 8;
        params.push(
          crypto.randomUUID(), actor.businessId, correction.inventoryItemId, -correction.units,
          claim.id, `claim-stock-reconcile-${correction.cardId}`,
          `Correccion de ingreso duplicado desde claim: ${correction.productName}`, actor.id
        );
        return `($${offset + 1}, $${offset + 2}, $${offset + 3}, 'claim_stock_reconcile', $${offset + 4}, 'claim', $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8})`;
      });
      await db.query(`
        insert into inventory_movements (
          id, business_id, inventory_item_id, movement_type, quantity_delta,
          reference_type, reference_id, idempotency_key, note, created_by
        ) values ${values.join(",")}
      `, params);
    }
    if (corrections.length) {
      const cardIds = corrections.map((correction) => correction.cardId);
      await db.query(`
        update claim_cards
        set stocked_quantity = 0,
            stock_origin = 'existing',
            updated_at = now()
        where business_id = $1 and id = any($2::uuid[])
      `, [actor.businessId, cardIds]);
    }
    const pending = await db.query<{ id: string }>(`
      select id
      from claim_cards
      where claim_id = $1 and business_id = $2
        and (
          inventory_item_id is null
          or (stock_origin = 'claim_added' and stocked_quantity <> quantity)
        )
      order by sort_order, created_at
    `, [claim.id, actor.businessId]);
    for (const card of pending.rows) await syncClaimCardStock(db, String(card.id), actor);
    const correctedUnits = corrections.reduce((sum, correction) => sum + correction.units, 0);
    await writeAudit(db, actor, "claim.stock.reconcile", "claim", claim.id, null, {
      checkedCards: workspace.cards.length,
      correctedCards: corrections.length,
      correctedUnits
    });
    return {
      workspace: await listClaimsWorkspace(db, actor.businessId),
      checkedCards: workspace.cards.length,
      correctedCards: corrections.length,
      correctedUnits
    };
  });
}

async function syncClaimCardStock(db: PGlite, cardId: string, actor: AuthenticatedUser, preparedCard?: ClaimCard): Promise<string> {
  const state = await db.query<{ claim_id: string; quantity: number; stocked_quantity: number; inventory_item_id: string | null; stock_origin: string }>(`
    select claim_id, quantity, stocked_quantity, inventory_item_id, stock_origin
    from claim_cards
    where id = $1 and business_id = $2
    limit 1
  `, [cardId, actor.businessId]);
  const row = state.rows[0];
  if (!row) throw new Error("La carta ya no existe en el claim activo.");
  const card = preparedCard ?? (await listClaimCards(db, String(row.claim_id), actor.businessId)).find((item) => item.id === cardId);
  if (!card) throw new Error("No se pudo preparar la carta del claim para stock.");
  const resolved = row.inventory_item_id
    ? { inventoryItemId: row.inventory_item_id, created: false }
    : await resolveInventoryItemForClaimCard(db, card, actor);
  const inventoryItemId = resolved.inventoryItemId;
  if (row.stock_origin === "existing") {
    const item = await getInventoryItem(db, inventoryItemId, actor.businessId);
    if (!item) throw new Error(`${card.productName}: la carta vinculada ya no existe en stock.`);
    return inventoryItemId;
  }
  const createdFromThisClaim = resolved.created || Boolean((await db.query<{ found: boolean }>(`
    select exists (
      select 1
      from audit_log
      where business_id = $1
        and action = 'inventory.create_from_claim'
        and entity_type = 'inventory_item'
        and entity_id = $2
        and coalesce(after_data->>'claimCardId', '') = $3
    ) as found
  `, [actor.businessId, inventoryItemId, cardId])).rows[0]?.found);
  if (!createdFromThisClaim) {
    const wronglyAdded = Math.max(0, Math.floor(Number(row.stocked_quantity) || 0));
    if (wronglyAdded > 0) {
      await db.query(`
        update inventory_items
        set quantity_on_hand = greatest(quantity_reserved, quantity_on_hand - $1),
            updated_at = now()
        where id = $2 and business_id = $3
      `, [wronglyAdded, inventoryItemId, actor.businessId]);
      await db.query(`
        insert into inventory_movements (
          id, business_id, inventory_item_id, movement_type, quantity_delta,
          reference_type, reference_id, idempotency_key, note, created_by
        ) values ($1, $2, $3, 'claim_stock_reconcile', $4, 'claim', $5, $6, $7, $8)
      `, [
        crypto.randomUUID(),
        actor.businessId,
        inventoryItemId,
        -wronglyAdded,
        String(row.claim_id),
        `claim-stock-reconcile-${cardId}`,
        `Correccion de ingreso duplicado desde claim: ${card.productName}`,
        actor.id
      ]);
    }
    await db.query(`
      update claim_cards
      set inventory_item_id = $1,
          stocked_quantity = 0,
          stock_origin = 'existing',
          updated_at = now()
      where id = $2 and business_id = $3
    `, [inventoryItemId, cardId, actor.businessId]);
    return inventoryItemId;
  }
  const targetQuantity = Math.max(1, Math.floor(Number(row.quantity) || 1));
  const stockedQuantity = Math.max(0, Math.floor(Number(row.stocked_quantity) || 0));
  const quantityDelta = targetQuantity - stockedQuantity;
  if (quantityDelta < 0) {
    const item = await getInventoryItem(db, inventoryItemId, actor.businessId);
    if (!item || item.availableQuantity < Math.abs(quantityDelta)) {
      throw new Error(`${card.productName}: no se puede reducir el claim porque esas unidades ya no estan disponibles.`);
    }
  }
  if (quantityDelta !== 0) {
    await db.query(`
      update inventory_items
      set quantity_on_hand = quantity_on_hand + $1,
          updated_at = now()
      where id = $2 and business_id = $3
    `, [quantityDelta, inventoryItemId, actor.businessId]);
    await db.query(`
      insert into inventory_movements (
        id, business_id, inventory_item_id, movement_type, quantity_delta,
        reference_type, reference_id, idempotency_key, note, created_by
      ) values ($1, $2, $3, 'claim_stock_in', $4, 'claim', $5, $6, $7, $8)
    `, [
      crypto.randomUUID(),
      actor.businessId,
      inventoryItemId,
      quantityDelta,
      String(row.claim_id),
      `claim-stock-sync-${cardId}-${crypto.randomUUID()}`,
      quantityDelta > 0 ? `Ingreso desde claim: ${card.productName}` : `Correccion de cantidad del claim: ${card.productName}`,
      actor.id
    ]);
  }
  await db.query(`
    update claim_cards
    set inventory_item_id = $1,
        stocked_quantity = $2,
        updated_at = now()
    where id = $3 and business_id = $4
  `, [inventoryItemId, targetQuantity, cardId, actor.businessId]);
  return inventoryItemId;
}

async function resolveInventoryItemForClaimCard(
  db: PGlite,
  card: ClaimCard,
  actor: AuthenticatedUser
): Promise<{ inventoryItemId: string; created: boolean }> {
  const existing = card.priceChartingId ? await db.query<{ inventory_item_id: string }>(`
    select ii.id as inventory_item_id
    from external_identifiers ei
    join external_sources es on es.id = ei.source_id
    join inventory_items ii on ii.product_id = ei.product_id
      and (ei.variant_id is null or ii.variant_id = ei.variant_id)
    join card_variants v on v.id = ii.variant_id
    where ei.business_id = $1 and es.name = 'pricecharting' and ei.external_id = $2
    order by ii.active desc, case when upper(coalesce(v.language, '')) in ('EN', '') then 0 else 1 end, ii.created_at desc
    limit 1
  `, [actor.businessId, card.priceChartingId]) : { rows: [] };
  if (existing.rows[0]) return { inventoryItemId: String(existing.rows[0].inventory_item_id), created: false };

  const catalogEntry = card.priceChartingId ? await getPriceChartingCacheEntry(db, card.priceChartingId) : null;
  const language = catalogEntry?.languageGroup === "japanese" ? "JA" : catalogEntry?.languageGroup === "chinese" ? "ZH" : "EN";
  const productId = crypto.randomUUID();
  const variantId = crypto.randomUUID();
  const itemId = crypto.randomUUID();
  const sku = card.priceChartingId ? `PKM-PC-${card.priceChartingId}` : buildSku({
    name: card.productName,
    expansion: card.expansionName || "Claim",
    number: card.cardNumber,
    language,
    condition: "NM",
    finish: inferFinishFromPriceChartingName(card.productName),
    quantityOnHand: 0
  });
  await db.query(`
    insert into card_products (id, business_id, name, expansion, card_number, image_url, notes)
    values ($1, $2, $3, $4, $5, $6, $7)
  `, [productId, actor.businessId, cleanPriceChartingProductName(card.productName), card.expansionName || "Claim", card.cardNumber || null, card.imageUrl || null, `Creado desde claim ${card.claimId}`]);
  await db.query(`
    insert into card_variants (id, business_id, product_id, language, condition, finish)
    values ($1, $2, $3, $4, 'NM', $5)
  `, [variantId, actor.businessId, productId, language, inferFinishFromPriceChartingName(card.productName)]);
  await db.query(`
    insert into inventory_items (id, business_id, sku, product_id, variant_id, location, quantity_on_hand, quantity_reserved, active)
    values ($1, $2, $3, $4, $5, 'Claim', 0, 0, true)
  `, [itemId, actor.businessId, sku, productId, variantId]);
  await db.query(`
    insert into current_prices (inventory_item_id, business_id, price_ars, price_usd, manual_override)
    values ($1, $2, $3, $4, true)
  `, [itemId, actor.businessId, card.finalPriceArs || card.suggestedArs || 0, card.finalPriceUsd || card.pcPriceUsd || null]);
  await upsertExternalIdentifier(db, actor.businessId, productId, variantId, "pricecharting", card.priceChartingId, card.canonicalUrl);
  await writeAudit(db, actor, "inventory.create_from_claim", "inventory_item", itemId, null, { claimId: card.claimId, claimCardId: card.id, priceChartingId: card.priceChartingId, sku });
  return { inventoryItemId: itemId, created: true };
}

export async function archiveActiveClaim(db: PGlite, actor: AuthenticatedUser): Promise<ClaimsWorkspace> {
  const workspace = await listClaimsWorkspace(db, actor.businessId);
  const claim = workspace.activeClaim;
  if (!claim) throw new Error("No hay un claim activo para cancelar.");
  await inventoryTransaction(db, async (db) => {
    for (const card of workspace.cards) await syncClaimCardStock(db, card.id, actor);
    await db.query(`
      update claim_sessions
      set status = 'archived',
        closed_at = now(),
        updated_at = now()
      where id = $1 and business_id = $2 and status = 'open'
    `, [claim.id, actor.businessId]);
    await writeAudit(db, actor, "claim.archive", "claim", claim.id, workspace, { reason: "cancelled_by_user" });
  });
  return listClaimsWorkspace(db, actor.businessId);
}

function normalizeCommerceLines(lines: CommerceLineInput[]): CommerceLineInput[] {
  if (!Array.isArray(lines)) return [];
  const grouped = new Map<string, CommerceLineInput>();
  for (const raw of lines) {
    const line = { inventoryItemId: String(raw.inventoryItemId || ""), quantity: Number(raw.quantity), unitPriceArs: Number(raw.unitPriceArs) };
    if (!line.inventoryItemId) throw new Error("Falta identificar una carta del carrito");
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) throw new Error("Las cantidades deben ser enteros positivos");
    if (!Number.isFinite(line.unitPriceArs) || line.unitPriceArs < 0) throw new Error("El precio de venta no es valido");
    const existing = grouped.get(line.inventoryItemId);
    grouped.set(line.inventoryItemId, existing ? { ...line, quantity: existing.quantity + line.quantity } : line);
  }
  return [...grouped.values()];
}

export async function loadExampleInventory(db: PGlite, actor: AuthenticatedUser): Promise<ExampleInventoryResult> {
  const examples: UpsertInventoryInput[] = [
    {
      sku: "UT-EX-FLAREON-RC28-EN-NM",
      name: "Flareon EX",
      expansion: "Generations",
      number: "RC28",
      imageUrl: "https://images.pokemontcg.io/g1/rc28_hires.png",
      language: "EN",
      condition: "NM",
      finish: "holo",
      location: "Carpeta vitrina A",
      quantityOnHand: 1,
      quantityReserved: 0,
      priceArs: 183500,
      priceUsd: 117.05,
      notes: "Ejemplo local para validar inventario"
    },
    {
      sku: "UT-EX-SYLVEON-RC32-EN-NM",
      name: "Sylveon EX",
      expansion: "Generations",
      number: "RC32",
      imageUrl: "https://images.pokemontcg.io/g1/rc32_hires.png",
      language: "EN",
      condition: "NM",
      finish: "holo",
      location: "Carpeta vitrina A",
      quantityOnHand: 2,
      quantityReserved: 1,
      priceArs: 179000,
      priceUsd: 114.35,
      notes: "Ejemplo con una unidad reservada"
    },
    {
      sku: "UT-EX-ODDISH-DB-JA-NM",
      name: "Oddish",
      expansion: "Japanese Double Blaze",
      number: "001",
      imageUrl: "",
      language: "JA",
      condition: "NM",
      finish: "normal",
      location: "Caja japonesas B",
      quantityOnHand: 4,
      quantityReserved: 0,
      priceArs: 3000,
      priceUsd: 2.4,
      notes: "Ejemplo de carta japonesa"
    },
    {
      sku: "UT-EX-WIGGLY-SK-JA-LP",
      name: "Wigglytuff",
      expansion: "Japanese Skyscraping Perfection",
      number: "040",
      imageUrl: "",
      language: "JA",
      condition: "LP",
      finish: "normal",
      location: "Caja japonesas B",
      quantityOnHand: 3,
      quantityReserved: 0,
      priceArs: 3000,
      priceUsd: 2.4,
      notes: "Ejemplo de condicion LP"
    },
    {
      sku: "UT-EX-PIKACHU-PROMO-ES-MP",
      name: "Pikachu Promo",
      expansion: "Destellos Iniciales",
      number: "025",
      imageUrl: "https://images.pokemontcg.io/sv3pt5/25_hires.png",
      language: "ES",
      condition: "MP",
      finish: "reverse",
      location: "Caja ofertas",
      quantityOnHand: 0,
      quantityReserved: 0,
      priceArs: 2900,
      priceUsd: 2.25,
      notes: "Ejemplo sin disponible"
    }
  ];

  let created = 0;
  let skipped = 0;
  for (const example of examples) {
    const existing = example.sku ? await findStockBySku(db, actor.businessId, example.sku) : null;
    if (existing) {
      skipped += 1;
      continue;
    }
    const item = await upsertInventoryItem(db, example, actor);
    await db.query(`
      insert into inventory_movements (id, business_id, inventory_item_id, movement_type, quantity_delta, reference_type, idempotency_key, note, created_by)
      values ($1, $2, $3, 'import', $4, 'example_data', $5, $6, $7)
      on conflict (business_id, idempotency_key) do nothing
    `, [
      crypto.randomUUID(),
      actor.businessId,
      item.id,
      example.quantityOnHand,
      `example-initial-${example.sku}`,
      "Carga inicial de ejemplos locales",
      actor.id
    ]);
    created += 1;
  }
  return { created, skipped };
}

export async function previewInventorySnapshot(db: PGlite, csvText: string, businessId = demoBusinessId): Promise<{ rows: SnapshotPreviewRow[]; summary: { creates: number; updates: number; review: number; invalid: number } }> {
  const rows = parseSnapshotCsv(csvText);
  const stock = await listStockInternal(db, businessId);
  const seen = new Set<string>();
  const priceChartingCache = new Map<string, SnapshotPreviewRow["priceChartingCandidates"]>();
  const preview: SnapshotPreviewRow[] = [];
  for (const row of rows) {
    const translatedName = translateImportName(row.name);
    const warnings = validateSnapshotRow(row);
    const duplicatedSku = Boolean(row.sku && seen.has(row.sku));
    if (duplicatedSku) warnings.push("SKU duplicado dentro del archivo");
    if (row.sku) seen.add(row.sku);
    const existing = row.sku ? await findStockBySku(db, businessId, row.sku) : null;
    const existingPriceCharting = existing?.product.identifiers.find((identifier) => identifier.source === "pricecharting");
    const candidates = existing ? [] : findImportCandidates(row, stock.items);
    const rowWithExistingIdentifier = existingPriceCharting
      ? { ...row, priceChartingId: row.priceChartingId || existingPriceCharting.externalId, priceChartingUrl: row.priceChartingUrl || existingPriceCharting.url || "" }
      : row;
    const priceChartingCacheKey = getPriceChartingImportCandidateCacheKey(rowWithExistingIdentifier);
    let priceChartingCandidates = priceChartingCache.get(priceChartingCacheKey);
    if (!priceChartingCandidates) {
      priceChartingCandidates = await findPriceChartingImportCandidates(db, rowWithExistingIdentifier);
      priceChartingCache.set(priceChartingCacheKey, priceChartingCandidates);
    }
    const matchedPriceCharting = priceChartingCandidates.length === 1 ? priceChartingCandidates[0] : undefined;
    const resolvedName = resolveSnapshotImportName(row, translatedName, matchedPriceCharting);
    if (!row.sku) warnings.push("No tiene SKU: se generara al crear la carta");
    if (candidates.length > 1) warnings.push("Se encontraron varias coincidencias posibles");
    else if (candidates.length === 1) warnings.push("Existe una carta similar: confirma si corresponde actualizarla");
    if (translatedName !== row.name.trim()) warnings.push(`Nombre traducido para busqueda: ${translatedName}`);
    if (!rowWithExistingIdentifier.priceChartingId && !matchedPriceCharting) {
      if (priceChartingCandidates.length > 1) warnings.push("Elegir coincidencia PriceCharting antes de importar");
      else warnings.push("No se encontro coincidencia en PriceCharting");
    }
    const invalid = duplicatedSku || hasFatalImportWarning(warnings);
    const action = invalid
      ? "invalid"
      : candidates.length || priceChartingCandidates.length > 1
        ? "review"
        : existing
          ? "update"
          : "create";
    preview.push({
      ...rowWithExistingIdentifier,
      name: resolvedName,
      imageUrl: row.imageUrl || matchedPriceCharting?.imageUrl || "",
      priceChartingId: rowWithExistingIdentifier.priceChartingId || matchedPriceCharting?.priceChartingId || "",
      priceChartingUrl: rowWithExistingIdentifier.priceChartingUrl || matchedPriceCharting?.canonicalUrl || "",
      action,
      warnings,
      existingSku: existing?.sku,
      translatedName: translatedName !== row.name.trim() ? translatedName : undefined,
      candidates,
      priceChartingCandidates
    });
  }
  return {
    rows: preview,
    summary: {
      creates: preview.filter((row) => row.action === "create").length,
      updates: preview.filter((row) => row.action === "update").length,
      review: preview.filter((row) => row.action === "review").length,
      invalid: preview.filter((row) => row.action === "invalid").length
    }
  };
}

export async function applyInventorySnapshot(
  db: PGlite,
  csvText: string,
  actor: AuthenticatedUser,
  resolutions: Array<{ rowNumber: number; resolution: "create" | "update" | "ignore"; matchedInventoryItemId?: string; priceChartingId?: string }> = [],
  options: { batchName?: string; defaultLocation?: string; defaultInventoryStatus?: string; note?: string } = {}
): Promise<{ applied: number; skipped: number; importRunId: string; alreadyApplied?: boolean }> {
  if (!inventoryTransactions.has(db)) return inventoryTransaction(db, (connection) => applyInventorySnapshot(connection, csvText, actor, resolutions, options));
  const requestKey = crypto.createHash("sha256").update(JSON.stringify({csvText: csvText.trim(), options, resolutions: [...resolutions].sort((a, b) => a.rowNumber - b.rowNumber)})).digest("hex");
  const previous = await db.query<{ id: string; applied_rows: number; summary_json: { skipped?: number } }>(
    "select id, applied_rows, summary_json from import_runs where business_id = $1 and source = 'stock_csv' and status = 'completed' and summary_json->>'requestKey' = $2 limit 1", [actor.businessId, requestKey]);
  if (previous.rows[0]) return { applied: Number(previous.rows[0].applied_rows), skipped: Number(previous.rows[0].summary_json.skipped || 0), importRunId: previous.rows[0].id, alreadyApplied: true };
  const preview = await previewInventorySnapshot(db, csvText, actor.businessId);
  if (preview.summary.invalid > 0) throw new Error("La importacion tiene filas invalidas. Corregilas antes de aplicar.");
  const mobileReceipts = await db.query<{ id: string; status: string; applied_at: string | null }>("select id, status, applied_at from mobile_inventory_entries where business_id = $1", [actor.businessId]);
  const mobileById = new Map(mobileReceipts.rows.map((row) => [row.id, row]));
  const alreadyLoadedMobile = (row: SnapshotPreviewRow) => Boolean(row.mobileEntryId && mobileById.get(row.mobileEntryId)?.applied_at);
  const resolutionByRow = new Map(resolutions.map((item) => [item.rowNumber, item]));
  const unresolved = preview.rows.filter((row) => row.action === "review" && !alreadyLoadedMobile(row) && !resolutionByRow.has(row.rowNumber));
  if (unresolved.length) throw new Error(`Quedan ${unresolved.length} filas con coincidencias por revisar.`);
  const importRunId = crypto.randomUUID();
  const batchName = String(options.batchName || "").trim();
  const defaultLocation = String(options.defaultLocation || "").trim();
  const defaultInventoryStatus = normalizeInventoryStatus(options.defaultInventoryStatus || "available");
  const summary = {
    requestKey,
    ...preview.summary,
    units: preview.rows.reduce((sum, row) => sum + (row.quantityOnHand || 0), 0),
    valueArs: preview.rows.reduce((sum, row) => sum + (row.quantityOnHand || 0) * (row.priceArs || 0), 0),
    withPriceCharting: preview.rows.filter((row) => row.priceChartingId || row.priceChartingCandidates.length === 1 || resolutionByRow.get(row.rowNumber)?.priceChartingId).length,
    batchName,
    defaultLocation,
    defaultInventoryStatus
  };
  await db.query(`
    insert into import_runs (
      id, business_id, source, status, file_name, total_rows, review_rows,
      applied_rows, batch_name, default_location, note, summary_json, created_by
    ) values ($1, $2, 'stock_csv', 'running', $3, $4, $5, 0, $6, $7, $8, $9::jsonb, $10)
  `, [
    importRunId,
    actor.businessId,
    batchName || "Carga stock",
    preview.rows.length,
    preview.summary.review,
    batchName,
    defaultLocation,
    String(options.note || "").trim(),
    JSON.stringify(summary),
    actor.id
  ]);
  let applied = 0;
  let skipped = 0;
  try {
    for (const row of preview.rows) {
      if (alreadyLoadedMobile(row)) {
        skipped += 1;
        await recordImportRow(db, actor.businessId, importRunId, row, "ignored", "Captura ya cargada al inventario");
        continue;
      }
      if (row.mobileEntryId && mobileById.get(row.mobileEntryId)?.status !== "pending") throw new Error("La captura movil ya no esta pendiente. Actualiza la pre-base.");
      const resolution = resolutionByRow.get(row.rowNumber);
      if (resolution?.resolution === "ignore") {
        skipped += 1;
        await recordImportRow(db, actor.businessId, importRunId, row, "ignored", "Ignorada por decision del usuario");
        continue;
      }
      let resolvedRow: UpsertInventoryInput = {
        ...row,
        intakeBatch: row.intakeBatch || batchName,
        location: row.location || defaultLocation,
        inventoryStatus: row.inventoryStatus || defaultInventoryStatus
      };
      const selectedPriceCharting = resolution?.priceChartingId
        ? row.priceChartingCandidates.find((candidate) => candidate.priceChartingId === resolution.priceChartingId)
        : row.priceChartingCandidates.length === 1 ? row.priceChartingCandidates[0] : undefined;
      if (selectedPriceCharting) {
        resolvedRow = {
          ...resolvedRow,
          priceChartingId: selectedPriceCharting.priceChartingId,
          priceChartingUrl: selectedPriceCharting.canonicalUrl,
          imageUrl: resolvedRow.imageUrl || selectedPriceCharting.imageUrl || "",
          priceUsd: resolvedRow.priceUsd ?? selectedPriceCharting.loosePriceUsd
        };
      }
      if (resolution?.resolution === "update") {
        const selected = row.candidates.find((candidate) => candidate.inventoryItemId === resolution.matchedInventoryItemId);
        if (!selected) throw new Error(`Fila ${row.rowNumber}: elegi una coincidencia valida para actualizar.`);
        resolvedRow = { ...resolvedRow, sku: selected.sku };
      }
      resolvedRow = {
        ...resolvedRow,
        stockMovementReferenceType: "import",
        stockMovementNote: `Importacion de stock${batchName ? ` - ${batchName}` : ""}, fila ${row.rowNumber}`
      };
      const saved = row.mobileEntryId ? await addInventoryStock(db, resolvedRow, actor) : await upsertInventoryItem(db, resolvedRow, actor);
      if (row.mobileEntryId) {
        await updateMobileInventoryEntryStatus(db, row.mobileEntryId, "reviewed", actor);
        await db.query("update mobile_inventory_entries set applied_at = now() where id = $1 and business_id = $2", [row.mobileEntryId, actor.businessId]);
        mobileById.set(row.mobileEntryId, { id: row.mobileEntryId, status: "reviewed", applied_at: "loaded" });
      }
      await recordImportRow(db, actor.businessId, importRunId, row, resolution?.resolution || row.action, "", saved.id);
      applied += 1;
    }
    await db.query("update import_runs set status = 'completed', applied_rows = $1, summary_json = summary_json || $3::jsonb, updated_at = now() where id = $2", [applied, importRunId, JSON.stringify({ skipped })]);
  } catch (error) {
    // The outer transaction rolls back both the run and every stock write.
    // Preserve the original error; PostgreSQL rejects writes after a SQL failure.
    throw error;
  }
  return { applied, skipped, importRunId };
}

async function recordImportRow(
  db: PGlite,
  businessId: string,
  importRunId: string,
  row: SnapshotPreviewRow,
  status: string,
  reviewReason = "",
  matchedInventoryItemId?: string
): Promise<void> {
  await db.query(`
    insert into import_rows (
      id, business_id, import_run_id, row_number, status, raw_payload,
      matched_inventory_item_id, review_reason
    ) values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
    on conflict (import_run_id, row_number) do update set
      status = excluded.status,
      raw_payload = excluded.raw_payload,
      matched_inventory_item_id = excluded.matched_inventory_item_id,
      review_reason = excluded.review_reason
  `, [
    crypto.randomUUID(),
    businessId,
    importRunId,
    row.rowNumber,
    status,
    JSON.stringify(row),
    matchedInventoryItemId || null,
    reviewReason || row.warnings.join("; ")
  ]);
}

async function findPriceChartingImportCandidates(db: PGlite, row: UpsertInventoryInput): Promise<SnapshotPreviewRow["priceChartingCandidates"]> {
  if (row.priceChartingId) {
    const selected = await db.query<Record<string, unknown>>(`
      select pricecharting_id, pricecharting_url as canonical_url, product_name, normalized_name,
        expansion_name, normalized_expansion, card_number,
        coalesce(pricecharting_price_usd, tcgplayer_price_usd) as loose_price_usd,
        image_url, search_key
      from unified_catalog_cards
      where pricecharting_id = $1
      limit 1
    `, [row.priceChartingId.trim()]);
    return selected.rows.map((candidate) => toPriceChartingImportCandidate(candidate, row, ["ID PriceCharting del CSV"]));
  }

  const queryName = normalizeImportNameForCatalogSearch(row.name);
  const queryExpansion = normalizeImportText(row.expansion);
  const queryNumber = normalizeImportCardNumber(row.number || "");
  const queryNumberPrimary = primaryImportCardNumber(row.number || "");
  if (!queryName && !queryExpansion && !queryNumber) return [];

  if (queryExpansion && queryNumber) {
    const exactResult = await db.query<Record<string, unknown>>(`
      select pce.pricecharting_id, pce.pricecharting_url as canonical_url, pce.product_name, pce.normalized_name,
        pce.expansion_name, pce.normalized_expansion, pce.card_number,
        coalesce(pce.pricecharting_price_usd, pce.tcgplayer_price_usd) as loose_price_usd,
        pce.image_url, pce.search_key, pce.language_group
      from unified_catalog_cards pce
      where
        (
          lower(pce.card_number) = lower($2)
          or lower(pce.card_number) = lower($3)
          or lower(split_part(pce.card_number, '/', 1)) = lower($3)
        )
        and (
          pce.normalized_expansion = $1
          or pce.normalized_expansion like '%' || $1 || '%'
          or $1 like '%' || pce.normalized_expansion || '%'
          or pce.search_key like '%' || $1 || '%'
        )
      limit 24
    `, [queryExpansion, row.number || "", queryNumberPrimary]);
    const exactCandidates = finalizePriceChartingImportCandidates(exactResult.rows, row);
    if (exactCandidates.length) return exactCandidates;
  }

  const result = await db.query<Record<string, unknown>>(`
    select pce.pricecharting_id, pce.pricecharting_url as canonical_url, pce.product_name, pce.normalized_name,
      pce.expansion_name, pce.normalized_expansion, pce.card_number,
      coalesce(pce.pricecharting_price_usd, pce.tcgplayer_price_usd) as loose_price_usd,
      pce.image_url, pce.search_key, pce.language_group
    from unified_catalog_cards pce
    where
      (
        (
          $3 <> ''
          and (
            lower(pce.card_number) = lower($3)
            or lower(pce.card_number) = lower($4)
            or lower(split_part(pce.card_number, '/', 1)) = lower($4)
          )
          and (
            $2 = ''
            or pce.normalized_expansion = $2
            or pce.normalized_expansion like '%' || $2 || '%'
            or $2 like '%' || pce.normalized_expansion || '%'
          )
        )
        or (
          $1 <> ''
          and pce.search_key like '%' || $1 || '%'
          and (
            $2 = ''
            or pce.normalized_expansion like '%' || $2 || '%'
            or $2 like '%' || pce.normalized_expansion || '%'
            or pce.search_key like '%' || $2 || '%'
          )
        )
        or (
          $1 <> '' and $3 <> ''
          and pce.search_key like '%' || $1 || '%'
          and (
            lower(pce.card_number) = lower($3)
            or lower(pce.card_number) = lower($4)
            or lower(split_part(pce.card_number, '/', 1)) = lower($4)
          )
        )
      )
    limit 40
  `, [queryName, queryExpansion, row.number || "", queryNumberPrimary]);

  return finalizePriceChartingImportCandidates(result.rows, row);
}

function getPriceChartingImportCandidateCacheKey(row: UpsertInventoryInput): string {
  return [
    row.priceChartingId ? `id:${row.priceChartingId.trim()}` : "",
    normalizeImportNameForCatalogSearch(row.name),
    normalizeImportText(row.expansion),
    normalizeImportCardNumber(row.number || ""),
    normalizeImportText(row.finish || "")
  ].join("|");
}

function finalizePriceChartingImportCandidates(rows: Record<string, unknown>[], row: UpsertInventoryInput): SnapshotPreviewRow["priceChartingCandidates"] {
  const translatedName = translateImportName(row.name);
  const queryName = normalizeImportNameForCatalogSearch(row.name);
  const queryExpansion = normalizeImportText(row.expansion);
  const queryNumber = normalizeImportCardNumber(row.number || "");
  let candidates = rows
    .map((candidate) => toPriceChartingImportCandidate(candidate, row))
    .filter((candidate) => !queryName || areImportNamesCompatible(translatedName, candidate.productName))
    .filter((candidate) => !queryNumber || areImportCardNumbersCompatible(row.number || "", candidate.cardNumber))
    .filter((candidate) => !queryExpansion || areImportExpansionsCompatible(row.expansion, candidate.expansionName))
    .filter((candidate) => candidate.confidence >= 50)
    .sort((left, right) => right.confidence - left.confidence || left.productName.localeCompare(right.productName));
  const explicitFinish = explicitImportFinish(row);
  const explicitVariantDetail = explicitImportVariantDetail(row);
  if (explicitFinish) {
    const finishMatches = candidates.filter((candidate) => doesProductNameMatchFinish(explicitFinish, candidate.productName));
    if (finishMatches.length) candidates = finishMatches;
  } else if (explicitVariantDetail) {
    const detailMatches = candidates.filter((candidate) => normalizeImportText(candidate.productName).includes(explicitVariantDetail));
    if (detailMatches.length) candidates = detailMatches;
  } else {
    const normalMatches = candidates.filter((candidate) => !isSpecialPriceChartingVariant(candidate.productName));
    if (normalMatches.length) candidates = normalMatches;
  }
  return dedupePriceChartingCandidates(candidates).slice(0, 6);
}

function toPriceChartingImportCandidate(row: Record<string, unknown>, input: UpsertInventoryInput, forcedReasons: string[] = []): SnapshotPreviewRow["priceChartingCandidates"][number] {
  const translatedName = translateImportName(input.name);
  const queryName = normalizeImportNameForCatalogSearch(input.name);
  const queryExpansion = normalizeImportText(input.expansion);
  const queryNumber = normalizeImportCardNumber(input.number || "");
  const candidateName = normalizeImportText(String(row.normalized_name || row.product_name || ""));
  const candidateExpansion = normalizeImportText(String(row.normalized_expansion || row.expansion_name || ""));
  const candidateNumber = normalizeImportCardNumber(String(row.card_number || ""));
  const reasons = [...forcedReasons];
  let confidence = forcedReasons.length ? 100 : 0;

  if (queryName && candidateName === queryName) { confidence += 36; reasons.push("mismo nombre"); }
  else if (queryName && areImportNamesCompatible(translatedName, String(row.product_name || ""))) { confidence += 32; reasons.push("mismo nombre base"); }
  if (queryExpansion && candidateExpansion === queryExpansion) { confidence += 32; reasons.push("misma expansion"); }
  else if (queryExpansion && areImportExpansionsCompatible(input.expansion, String(row.expansion_name || ""))) { confidence += 28; reasons.push("misma expansion"); }
  if (queryNumber && candidateNumber === queryNumber) { confidence += 38; reasons.push("mismo numero"); }
  else if (queryNumber && areImportCardNumbersCompatible(input.number || "", String(row.card_number || ""))) {
    confidence += 34;
    reasons.push("numero de carta equivalente");
  }
  const explicitFinish = explicitImportFinish(input);
  if (explicitFinish && doesProductNameMatchFinish(explicitFinish, String(row.product_name || ""))) {
    confidence += 12;
    reasons.push("acabado compatible");
  } else if (explicitFinish) {
    confidence -= 35;
  } else if (isSpecialPriceChartingVariant(String(row.product_name || ""))) {
    confidence -= 18;
    reasons.push("variante especial no pedida");
  }

  return {
    priceChartingId: String(row.pricecharting_id || ""),
    canonicalUrl: String(row.canonical_url || ""),
    productName: String(row.product_name || ""),
    expansionName: String(row.expansion_name || ""),
    cardNumber: String(row.card_number || ""),
    loosePriceUsd: optionalNumber(row.loose_price_usd) ?? null,
    imageUrl: row.image_url ? String(row.image_url) : undefined,
    confidence: Math.min(99, confidence),
    reasons: [...new Set(reasons)]
  };
}

function dedupePriceChartingCandidates(candidates: SnapshotPreviewRow["priceChartingCandidates"]): SnapshotPreviewRow["priceChartingCandidates"] {
  const seen = new Set<string>();
  const next: SnapshotPreviewRow["priceChartingCandidates"] = [];
  for (const candidate of candidates) {
    if (seen.has(candidate.priceChartingId)) continue;
    seen.add(candidate.priceChartingId);
    next.push(candidate);
  }
  return next;
}

function findImportCandidates(row: UpsertInventoryInput, items: DbStockRow[]): SnapshotPreviewRow["candidates"] {
  const translatedName = translateImportName(row.name);
  const queryName = normalizeImportNameForCatalogSearch(row.name);
  return items.map((item) => {
    const name = normalizeImportText(item.product.name);
    let confidence = 0;
    const reasons: string[] = [];
    if (queryName && name === queryName) { confidence += 48; reasons.push("mismo nombre"); }
    else if (queryName && (name.includes(queryName) || queryName.includes(name))) { confidence += 30; reasons.push("nombre similar"); }
    if (row.expansion && normalizeImportText(item.product.expansion) === normalizeImportText(row.expansion)) { confidence += 24; reasons.push("misma expansion"); }
    if (row.number && item.product.number && normalizeImportText(item.product.number) === normalizeImportText(row.number)) { confidence += 22; reasons.push("mismo numero"); }
    if (row.language && item.variant.language === row.language) { confidence += 8; reasons.push("mismo idioma"); }
    if (row.condition && item.variant.condition === row.condition) { confidence += 4; reasons.push("misma condicion"); }
    if ((row.gradingCompany || row.grade || item.variant.gradingCompany || item.variant.grade) && row.gradingCompany === item.variant.gradingCompany && row.grade === item.variant.grade) {
      confidence += 12;
      reasons.push("mismo grading");
    } else if ((row.gradingCompany || row.grade) && (item.variant.gradingCompany !== row.gradingCompany || item.variant.grade !== row.grade)) {
      confidence -= 18;
      reasons.push("distinto grading");
    }
    return {
      inventoryItemId: item.id,
      sku: item.sku,
      name: item.product.name,
      expansion: item.product.expansion,
      number: item.product.number,
      language: item.variant.language,
      condition: item.variant.condition,
      gradingCompany: item.variant.gradingCompany,
      grade: item.variant.grade,
      imageUrl: item.product.imageUrl,
      confidence: Math.min(99, confidence),
      reasons
    };
  }).filter((candidate) => candidate.confidence >= 30).sort((left, right) => right.confidence - left.confidence).slice(0, 3);
}

function hasFatalImportWarning(warnings: string[]): boolean {
  return warnings.some((warning) => !warning.startsWith("No tiene SKU")
    && !warning.startsWith("Se encontraron")
    && !warning.startsWith("Existe una carta similar")
    && !warning.startsWith("Elegir coincidencia PriceCharting")
    && !warning.startsWith("No se encontro coincidencia en PriceCharting")
    && !warning.startsWith("Nombre traducido")
    && !warning.startsWith("Precio no informado"));
}

function resolveSnapshotImportName(
  row: UpsertInventoryInput,
  translatedName: string,
  matchedPriceCharting?: SnapshotPreviewRow["priceChartingCandidates"][number]
): string {
  const clean = translatedName.trim() || row.name.trim();
  if (matchedPriceCharting && hasCjkText(row.name) && (!normalizeImportNameForCatalogSearch(row.name) || clean === row.name.trim())) {
    return matchedPriceCharting.productName;
  }
  return clean;
}

function translateImportName(value: string): string {
  const raw = String(value || "").trim();
  const names: Record<string, string> = {
    "ナゾノクサ": "Oddish",
    "プクリン": "Wigglytuff",
    "ミミッキュ": "Mimikyu",
    "ゼニガメ": "Squirtle",
    "ヒトカゲ": "Charmander",
    "フシギダネ": "Bulbasaur",
    "走路草": "Oddish",
    "胖可丁": "Wigglytuff",
    "超梦": "Mewtwo",
    "耿鬼": "Gengar",
    "谜拟丘": "Mimikyu",
    "ピカチュウ": "Pikachu",
    "リザードン": "Charizard",
    "イーブイ": "Eevee",
    "ミュウツー": "Mewtwo",
    "ゲンガー": "Gengar",
    "レックウザ": "Rayquaza",
    "杰尼龟": "Squirtle",
    "皮卡丘": "Pikachu",
    "伊布": "Eevee",
    "喷火龙": "Charizard"
  };
  if (names[raw]) return names[raw];
  const variantDetail = raw.match(/\s*(\[[^\]]+\])\s*$/)?.[1] || "";
  const baseName = raw.replace(/\[[^\]]+\]/g, " ").trim();
  return names[baseName] ? [names[baseName], variantDetail].filter(Boolean).join(" ") : raw;
}

function normalizeImportNameForCatalogSearch(value: string): string {
  const translated = translateImportName(value);
  if (hasCjkText(value)) {
    const normalizedBase = normalizeImportBaseProductName(translated);
    if (!normalizedBase || isWeakCjkImportSearchName(normalizedBase)) return "";
  }
  return normalizeImportText(translated);
}

function hasCjkText(value: string): boolean {
  return /[\u3040-\u30ff\u3400-\u9fff]/.test(String(value || ""));
}

function isWeakCjkImportSearchName(value: string): boolean {
  const normalized = normalizeImportText(value);
  return normalized.length <= 2 || ["ex", "gx", "v", "vstar", "vmax"].includes(normalized);
}

function normalizeImportText(value: string): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeImportCardNumber(value: string): string {
  return normalizeImportText(value).replace(/\s+/g, "");
}

function primaryImportCardNumber(value: string): string {
  const raw = String(value || "").trim();
  const primary = raw.split("/")[0] || raw;
  return normalizeImportCardNumber(primary).replace(/^0+([0-9])/, "$1");
}

function areImportCardNumbersCompatible(inputNumber: string, candidateNumber: string): boolean {
  const input = normalizeImportCardNumber(inputNumber);
  const candidate = normalizeImportCardNumber(candidateNumber);
  if (!input || !candidate) return false;
  if (input === candidate) return true;
  return primaryImportCardNumber(inputNumber) === primaryImportCardNumber(candidateNumber);
}

function areImportNamesCompatible(inputName: string, candidateName: string): boolean {
  const input = normalizeImportBaseProductName(inputName);
  const candidate = normalizeImportBaseProductName(candidateName);
  return Boolean(input && candidate && input === candidate);
}

function areImportExpansionsCompatible(inputExpansion: string, candidateExpansion: string): boolean {
  const input = normalizeImportExpansionName(inputExpansion);
  const candidate = normalizeImportExpansionName(candidateExpansion);
  if (!input || !candidate) return false;
  if (input === candidate) return true;
  return false;
}

function normalizeImportExpansionName(value: string): string {
  const removablePrefixes = new Set(["pokemon", "japanese", "chinese", "korean", "spanish", "french", "german", "italian", "portuguese"]);
  const words = normalizeImportText(value).split(" ").filter(Boolean);
  while (words.length && removablePrefixes.has(words[0])) words.shift();
  const normalized = words.join(" ");
  if (normalized === "wotc promo" || normalized === "wotc promos" || normalized === "black star promo" || normalized === "black star promos") return "promo";
  if (normalized === "promos" || normalized.endsWith(" promos")) return "promo";
  return normalized;
}

function normalizeImportBaseProductName(value: string): string {
  let text = normalizeImportText(value.replace(/\[[^\]]+\]/g, " ").replace(/:.+$/, " "));
  const specialPhrases = [
    "reverse holo",
    "cosmos holo",
    "master ball",
    "masterball",
    "poke ball",
    "pokeball",
    "pokemon center",
    "1st edition",
    "first edition",
    "holofoil",
    "holo foil",
    "holo",
    "foil",
    "reverse",
    "cosmos"
  ];
  for (const phrase of specialPhrases) {
    text = text.replace(new RegExp(`(^| )${phrase.replace(/ /g, " ")}($| )`, "g"), " ");
  }
  return text.replace(/\s+/g, " ").trim();
}

function normalizeFinishText(value: string): string {
  const text = normalizeImportText(value);
  if (text.includes("cosmos")) return "cosmos";
  if (text.includes("reverse")) return "reverse";
  if (text.includes("master ball") || text.includes("masterball")) return "masterball";
  if (text.includes("poke ball") || text.includes("pokeball")) return "pokeball";
  if (text.includes("holo") || text.includes("foil")) return "holo";
  return text;
}

function explicitImportFinish(input: Pick<UpsertInventoryInput, "name" | "finish">): string | null {
  const bracketDetail = String(input.name || "").match(/\[([^\]]+)\]/)?.[1] || "";
  if (isSpecificFinish(bracketDetail)) return bracketDetail;
  return isSpecificFinish(input.finish) ? input.finish : null;
}

function explicitImportVariantDetail(input: Pick<UpsertInventoryInput, "name">): string {
  const bracketDetail = String(input.name || "").match(/\[([^\]]+)\]/)?.[1] || "";
  return normalizeImportText(bracketDetail);
}

function isSpecificFinish(value: string): boolean {
  return ["cosmos", "reverse", "masterball", "pokeball", "holo"].includes(normalizeFinishText(value));
}

// Keep in sync with migration 0048_finish_from_name.sql.
export function finishFromName(name: string): string | null {
  const tags = normalizeImportText((String(name || "").match(/[[(][^\])]*[\])]/g) || []).join(" "));
  if (!tags) return null;
  if (tags.includes("cosmo")) return "cosmos holo";
  if (tags.includes("reverse")) return "reverse holo";
  if (/master ?ball/.test(tags)) return "master ball";
  if (/poke ?ball/.test(tags)) return "poke ball";
  if (tags.includes("holo")) return "holo";
  return null;
}

function isSpecialPriceChartingVariant(productName: string): boolean {
  const product = normalizeImportText(productName);
  return product.includes("holo")
    || product.includes("foil")
    || product.includes("reverse")
    || product.includes("cosmos")
    || product.includes("master ball")
    || product.includes("masterball")
    || product.includes("poke ball")
    || product.includes("pokeball")
    || product.includes("pokemon center")
    || product.includes("1st edition")
    || product.includes("first edition");
}

function doesProductNameMatchFinish(finish: string, productName: string): boolean {
  const expected = normalizeFinishText(finish);
  const product = normalizeImportText(productName);
  if (expected === "cosmos") return product.includes("cosmos");
  if (expected === "reverse") return product.includes("reverse");
  if (expected === "masterball") return product.includes("master ball") || product.includes("masterball");
  if (expected === "pokeball") return product.includes("poke ball") || product.includes("pokeball");
  if (expected === "holo") return product.includes("holo") || product.includes("foil");
  return false;
}

function toStockRow(row: Record<string, unknown>): DbStockRow {
  const item:DbStockRow = {
    itemKind: row.item_kind === "folder" ? "folder" : "standard",
    storefrontPublished: row.storefront_published === true,
    purchaseCost: optionalNumber(row.purchase_cost) ?? null,
    purchaseCurrency: String(row.purchase_currency || "ARS"),
    id: String(row.id),
    businessId: String(row.business_id),
    ownerUserId: String(row.owner_user_id || ""),
    ownerName: String(row.owner_name || "UltimoTurno"),
    sku: String(row.sku),
    location: String(row.location || ""),
    intakeBatch: String(row.intake_batch || ""),
    inventoryStatus: normalizeInventoryStatus(String(row.inventory_status || "")),
    tags: String(row.tags || ""),
    quantityOnHand: Number(row.quantity_on_hand),
    quantityReserved: Number(row.quantity_reserved),
    quantityAssigned: Number(row.assigned_quantity || 0),
    freeQuantity: Number(row.free_quantity || 0),
    active: Boolean(row.active),
    priceArs: Number(row.price_ars || 0),
    priceUsd: optionalNumber(row.price_usd) ?? null,
    priceReferences: {
      sale: {
        ars: Number(row.price_ars || 0),
        usd: optionalNumber(row.price_usd) ?? null
      },
      priceCharting: {
        usd: optionalNumber(row.pricecharting_loose_price_usd) ?? null,
        priceChartingId: String(row.pricecharting_id || ""),
        url: String(row.pricecharting_url || "")
      },
      tcgplayer: {
        usd: optionalNumber(row.tcgplayer_market_price_usd) ?? null,
        productId: String(row.tcgplayer_product_id || ""),
        url: String(row.tcgplayer_url || ""),
        subTypeName: String(row.tcgplayer_sub_type_name || ""),
        lowPriceUsd: optionalNumber(row.tcgplayer_low_price_usd) ?? null,
        midPriceUsd: optionalNumber(row.tcgplayer_mid_price_usd) ?? null,
        highPriceUsd: optionalNumber(row.tcgplayer_high_price_usd) ?? null,
        marketPriceUsd: optionalNumber(row.tcgplayer_market_price_usd) ?? null,
        directLowPriceUsd: optionalNumber(row.tcgplayer_direct_low_price_usd) ?? null
      },
      coolstuff: {
        usd: optionalNumber(row.coolstuff_price_usd) ?? null,
        url: String(row.coolstuff_url || "")
      }
    },
    lastPurchaseArs: optionalNumber(row.last_purchase_ars) ?? null,
    lastPurchaseAt: row.last_purchase_at ? String(row.last_purchase_at) : undefined,
    availableQuantity: Number(row.available_quantity),
    product: {
      id: String(row.product_id),
      businessId: String(row.business_id),
      name: String(row.product_name),
      expansion: String(row.expansion),
      number: row.card_number ? String(row.card_number) : undefined,
      imageUrl: row.image_url ? String(row.image_url) : undefined,
      identifiers: parseIdentifiers(row.identifiers)
    },
    variant: {
      id: String(row.variant_id),
      productId: String(row.product_id),
      language: String(row.language),
      condition: String(row.condition),
      finish: String(row.finish),
      gradingCompany: row.grading_company ? String(row.grading_company) : undefined,
      grade: row.grade ? String(row.grade) : undefined,
      gradingCert: row.grading_cert ? String(row.grading_cert) : undefined
    }
  };
  return guardMaultPriceReferences(item,row.mault_reference_links);
}

function toMobileInventoryEntry(row: Record<string, unknown>): MobileInventoryEntry {
  return {
    id: String(row.id || ""),
    businessId: String(row.business_id || ""),
    status: String(row.status || "pending") as MobileInventoryEntry["status"],
    helperName: String(row.helper_name || ""),
    source: String(row.source || "mobile"),
    matchType: String(row.match_type || "manual") as MobileInventoryEntry["matchType"],
    inventoryItemId: row.inventory_item_id ? String(row.inventory_item_id) : undefined,
    priceChartingId: String(row.pricecharting_id || ""),
    sku: String(row.sku || ""),
    name: String(row.name || ""),
    expansion: String(row.expansion || ""),
    number: String(row.card_number || ""),
    language: String(row.language || "EN"),
    condition: String(row.condition || "NM"),
    finish: String(row.finish || "normal"),
    gradingCompany: String(row.grading_company || ""),
    grade: String(row.grade || ""),
    location: String(row.location || ""),
    intakeBatch: String(row.intake_batch || ""),
    quantityOnHand: Number(row.quantity_on_hand || 0),
    priceArs: Number(row.price_ars || 0),
    priceUsd: optionalNumber(row.price_usd) ?? null,
    imageUrl: String(row.image_url || ""),
    notes: String(row.notes || ""),
    createdAt: String(row.created_at || ""),
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : undefined,
    reviewedByName: row.reviewed_by_name ? String(row.reviewed_by_name) : undefined
  };
}

export function summarizeDbStock(items: DbStockRow[]): DbStockSummary {
  return items.reduce<DbStockSummary>((summary, item) => {
    const itemValueArs = item.quantityOnHand * (item.folder?.valueArs ?? item.priceArs);
    summary.totalSkus += 1;
    summary.totalUnits += item.quantityOnHand;
    summary.reservedUnits += item.quantityReserved;
    summary.availableUnits += item.availableQuantity;
    summary.stockValueArs += item.availableQuantity * item.priceArs;
    if (item.inventoryStatus === "not_for_sale") {
      summary.collectionUnits += item.quantityOnHand;
      summary.collectionValueArs += itemValueArs;
    }
    summary.totalValueArs += item.folder || item.inventoryStatus === "not_for_sale" ? itemValueArs : item.availableQuantity * item.priceArs;
    return summary;
  }, { totalSkus: 0, totalUnits: 0, reservedUnits: 0, availableUnits: 0, stockValueArs: 0, collectionUnits: 0, collectionValueArs: 0, totalValueArs: 0 });
}

async function listClaimCards(db: PGlite, claimId: string, businessId: string): Promise<ClaimCard[]> {
  const result = await db.query<Record<string, unknown>>(`
    select cc.id, cc.claim_id, cc.section_id, cc.pricecharting_id, cc.canonical_url, cc.product_name, cc.expansion_name,
      cc.card_number,
      coalesce(
        nullif(case when pic.public_url like 'http://%' or pic.public_url like 'https://%' then pic.public_url else '' end, ''),
        nullif(case when pic.source_image_url like 'http://%' or pic.source_image_url like 'https://%' then pic.source_image_url else '' end, ''),
        nullif(case when cc.image_url like 'http://%' or cc.image_url like 'https://%' then cc.image_url else '' end, '')
      ) as image_url,
      cc.pc_price_usd, cc.suggested_ars, cc.final_price_ars,
      cc.final_price_usd, cc.final_name, cc.buyer, cc.quantity, cc.tags, cc.status, cc.grid_batch, cc.sort_order
    from claim_cards cc
    left join claim_sections cs on cs.id = cc.section_id
    left join pricecharting_image_cache pic on pic.pricecharting_id = cc.pricecharting_id
    where cc.claim_id = $1 and cc.business_id = $2
    order by coalesce(cs.sort_order, 999999), cc.sort_order, cc.created_at
  `, [claimId, businessId]);
  return result.rows.map((row) => ({
    id: String(row.id),
    claimId: String(row.claim_id),
    sectionId: String(row.section_id || ""),
    priceChartingId: String(row.pricecharting_id || ""),
    canonicalUrl: String(row.canonical_url || ""),
    productName: String(row.product_name || ""),
    expansionName: String(row.expansion_name || ""),
    cardNumber: String(row.card_number || ""),
    imageUrl: String(row.image_url || ""),
    pcPriceUsd: optionalNumber(row.pc_price_usd) ?? null,
    suggestedArs: Number(row.suggested_ars || 0),
    finalPriceArs: Number(row.final_price_ars || 0),
    finalPriceUsd: Number(row.final_price_usd || 0),
    finalName: String(row.final_name || ""),
    buyer: String(row.buyer || ""),
    quantity: Math.max(1, Number(row.quantity || 1)),
    tags: String(row.tags || ""),
    status: String(row.status || "draft") as ClaimCard["status"],
    gridBatch: String(row.grid_batch || ""),
    sortOrder: Number(row.sort_order || 0)
  }));
}

async function listClaimSections(db: PGlite, claimId: string, businessId: string): Promise<ClaimSection[]> {
  const result = await db.query<Record<string, unknown>>(`
    select id, claim_id, name, sort_order, created_at
    from claim_sections
    where claim_id = $1 and business_id = $2
    order by sort_order, created_at
  `, [claimId, businessId]);
  return result.rows.map((row) => ({
    id: String(row.id),
    claimId: String(row.claim_id),
    name: String(row.name || ""),
    sortOrder: Number(row.sort_order || 0),
    createdAt: String(row.created_at || "")
  }));
}

async function normalizeClaimSectionId(db: PGlite, claimId: string, businessId: string, sectionId: string): Promise<string> {
  const clean = String(sectionId || "").trim();
  if (!clean) return "";
  const result = await db.query<{ id: string }>("select id from claim_sections where id = $1 and claim_id = $2 and business_id = $3 limit 1", [clean, claimId, businessId]);
  if (!result.rows[0]) throw new Error("La seccion elegida no existe en este claim.");
  return clean;
}

async function listClaimFrees(db: PGlite, claimId: string, businessId: string): Promise<ClaimFree[]> {
  const result = await db.query<Record<string, unknown>>(`
    select id, claim_id, buyer, final_name, product_name, expansion_name, quantity,
      pricecharting_id, canonical_url, tags, notes
    from claim_frees
    where claim_id = $1 and business_id = $2
    order by created_at
  `, [claimId, businessId]);
  return result.rows.map((row) => ({
    id: String(row.id),
    claimId: String(row.claim_id),
    buyer: String(row.buyer || ""),
    finalName: String(row.final_name || ""),
    productName: String(row.product_name || ""),
    expansionName: String(row.expansion_name || ""),
    quantity: Number(row.quantity || 1),
    priceChartingId: String(row.pricecharting_id || ""),
    canonicalUrl: String(row.canonical_url || ""),
    tags: String(row.tags || ""),
    notes: String(row.notes || "")
  }));
}

function toClaimSession(row: Record<string, unknown>): ClaimSession {
  return {
    id: String(row.id),
    name: String(row.name || ""),
    status: String(row.status || "open") as ClaimSession["status"],
    sourceNote: String(row.source_note || ""),
    paymentDueAt: toIsoDate(row.payment_due_at),
    createdAt: String(row.created_at),
    closedAt: row.closed_at ? String(row.closed_at) : undefined,
    closedSaleIds: parseStringArray(row.closed_sale_ids)
  };
}

function splitClaimBuyers(value: string): string[] {
  return String(value || "").split(",").map((buyer) => buyer.trim()).filter(Boolean);
}

function normalizeBuyerKey(value: string): string {
  return normalizeClaimBuyerKey(value);
}

type ClaimOrderPlanCardLine = ClaimOrderPreviewLine & {
  kind: "card";
  card: ClaimCard;
};

type ClaimOrderPlanFreeLine = ClaimOrderPreviewLine & {
  kind: "free";
  free: ClaimFree;
};

type ClaimOrderPlanLine = ClaimOrderPlanCardLine | ClaimOrderPlanFreeLine;

type ClaimOrderPlanBuyer = Omit<ClaimOrderPreviewBuyer, "lines"> & {
  lines: ClaimOrderPlanLine[];
};

type ClaimOrderPlan = Omit<ClaimOrderPreview, "buyers"> & {
  buyers: ClaimOrderPlanBuyer[];
};

function claimCardBuyerAllocations(card: ClaimCard): Array<{ buyer: string; quantity: number }> {
  return allocateClaimBuyerUnits(card.buyer, card.quantity);
}

function claimFreeBuyerAllocations(free: ClaimFree): Array<{ buyer: string; quantity: number }> {
  return allocateClaimBuyerUnits(free.buyer, free.quantity);
}

function buildClaimOrderPlan(workspace: ClaimsWorkspace): ClaimOrderPlan {
  const claim = workspace.activeClaim;
  if (!claim) throw new Error("No hay un claim activo.");
  const cards = workspace.cards.filter((card) => card.status !== "ignored" && card.buyer.trim());
  const missingPrices = cards.filter((card) => card.finalPriceArs <= 0 && card.finalPriceUsd <= 0);
  if (missingPrices.length) throw new Error(`${missingPrices.length} cartas con comprador no tienen precio final.`);

  const groups = new Map<string, { buyer: string; lines: ClaimOrderPlanLine[] }>();
  const addLine = (buyer: string, line: ClaimOrderPlanLine) => {
    const key = normalizeBuyerKey(buyer);
    const current = groups.get(key);
    groups.set(key, { buyer: current?.buyer || buyer, lines: [...(current?.lines || []), line] });
  };

  for (const card of cards) {
    const displayName = card.finalName.trim() || buildClaimFinalName(card.productName, card.expansionName, card.finalPriceArs, card.finalPriceUsd);
    for (const allocation of claimCardBuyerAllocations(card)) {
      addLine(allocation.buyer, {
        kind: "card",
        card,
        claimCardId: card.id,
        claimFreeId: "",
        displayName,
        productName: card.productName,
        expansionName: card.expansionName,
        priceChartingId: card.priceChartingId,
        quantity: allocation.quantity,
        unitPriceArs: card.finalPriceArs,
        unitPriceUsd: card.finalPriceUsd,
        lineTotalArs: card.finalPriceArs * allocation.quantity,
        lineTotalUsd: card.finalPriceUsd * allocation.quantity,
        tags: card.tags,
        sourceReference: `claim:${claim.id}:${card.id}`
      });
    }
  }

  for (const free of workspace.frees) {
    for (const allocation of claimFreeBuyerAllocations(free)) {
      addLine(allocation.buyer, {
        kind: "free",
        free,
        claimCardId: "",
        claimFreeId: free.id,
        displayName: `FREE - ${free.finalName}`,
        productName: free.productName,
        expansionName: free.expansionName,
        priceChartingId: free.priceChartingId,
        quantity: allocation.quantity,
        unitPriceArs: 0,
        unitPriceUsd: 0,
        lineTotalArs: 0,
        lineTotalUsd: 0,
        tags: free.tags,
        sourceReference: `claim:${claim.id}:free:${free.id}`
      });
    }
  }

  if (!groups.size) throw new Error("El claim no tiene compradores para cerrar.");
  const buyers = [...groups.values()].map((group) => ({
    buyer: group.buyer,
    lines: group.lines,
    totalArs: group.lines.reduce((sum, line) => sum + line.lineTotalArs, 0),
    totalUsd: group.lines.reduce((sum, line) => sum + line.lineTotalUsd, 0),
    units: group.lines.reduce((sum, line) => sum + line.quantity, 0)
  }));

  return {
    claimId: claim.id,
    claimName: claim.name,
    issues: [],
    buyers,
    totals: {
      buyers: buyers.length,
      lines: buyers.reduce((sum, buyer) => sum + buyer.lines.length, 0),
      units: buyers.reduce((sum, buyer) => sum + buyer.units, 0),
      totalArs: buyers.reduce((sum, buyer) => sum + buyer.totalArs, 0),
      totalUsd: buyers.reduce((sum, buyer) => sum + buyer.totalUsd, 0)
    }
  };
}

function toClaimOrderPreview(plan: ClaimOrderPlan): ClaimOrderPreview {
  return {
    claimId: plan.claimId,
    claimName: plan.claimName,
    issues: plan.issues,
    totals: plan.totals,
    buyers: plan.buyers.map((buyer) => ({
      buyer: buyer.buyer,
      totalArs: buyer.totalArs,
      totalUsd: buyer.totalUsd,
      units: buyer.units,
      lines: buyer.lines.map((line) => toClaimOrderPreviewLine(line))
    }))
  };
}

function toClaimOrderPreviewLine(line: ClaimOrderPlanLine): ClaimOrderPreviewLine {
  return {
    kind: line.kind,
    claimCardId: line.claimCardId,
    claimFreeId: line.claimFreeId,
    displayName: line.displayName,
    productName: line.productName,
    expansionName: line.expansionName,
    cardNumber: line.kind === "card" ? line.card.cardNumber : "",
    priceChartingId: line.priceChartingId,
    quantity: line.quantity,
    unitPriceArs: line.unitPriceArs,
    unitPriceUsd: line.unitPriceUsd,
    lineTotalArs: line.lineTotalArs,
    lineTotalUsd: line.lineTotalUsd,
    tags: line.tags,
    sourceReference: line.sourceReference
  };
}

function summarizeClaim(cards: ClaimCard[], frees: ClaimFree[]): ClaimSummary {
  const activeCards = cards.filter((card) => card.status !== "ignored");
  const cardAllocations = activeCards.flatMap((card) => {
    try {
      return claimCardBuyerAllocations(card).map((allocation) => ({
        ...allocation,
        finalPriceArs: card.finalPriceArs,
        finalPriceUsd: card.finalPriceUsd
      }));
    } catch {
      return splitClaimBuyers(card.buyer).map((buyer) => ({
        buyer,
        quantity: 1,
        finalPriceArs: card.finalPriceArs,
        finalPriceUsd: card.finalPriceUsd
      }));
    }
  });
  const freeAllocations = frees.flatMap((free) => {
    try {
      return claimFreeBuyerAllocations(free);
    } catch {
      return splitClaimBuyers(free.buyer).map((buyer) => ({ buyer, quantity: 1 }));
    }
  });
  const buyers = new Set([...cardAllocations.map((allocation) => allocation.buyer), ...freeAllocations.map((allocation) => allocation.buyer)].filter(Boolean));
  return {
    cards: activeCards.reduce((sum, card) => sum + Math.max(1, Math.floor(Number(card.quantity) || 1)), 0),
    cardsWithBuyer: cardAllocations.reduce((sum, allocation) => sum + allocation.quantity, 0),
    buyers: buyers.size,
    missingPrices: activeCards.filter((card) => card.buyer.trim() && card.finalPriceArs <= 0 && card.finalPriceUsd <= 0).length,
    missingImages: activeCards.reduce((sum, card) => sum + (!card.imageUrl ? Math.max(1, Math.floor(Number(card.quantity) || 1)) : 0), 0),
    totalArs: cardAllocations.reduce((sum, allocation) => sum + allocation.finalPriceArs * allocation.quantity, 0),
    totalUsd: cardAllocations.reduce((sum, allocation) => sum + allocation.finalPriceUsd * allocation.quantity, 0),
    claimTotalArs: activeCards.reduce((sum, card) => sum + card.finalPriceArs * Math.max(1, Math.floor(Number(card.quantity) || 1)), 0),
    claimTotalUsd: activeCards.reduce((sum, card) => sum + card.finalPriceUsd * Math.max(1, Math.floor(Number(card.quantity) || 1)), 0),
    frees: frees.reduce((sum, free) => sum + free.quantity, 0)
  };
}

function buildClaimName(date = new Date()): string {
  const months = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  return `Claim ${date.getDate()} de ${months[date.getMonth()]}`;
}

function suggestClaimPriceArs(priceUsd: number | null | undefined): number {
  if (!priceUsd || priceUsd <= 0) return 0;
  const converted = priceUsd * 1510;
  const rounded = Math.ceil(converted / 500) * 500;
  return Math.max(800, rounded);
}

function buildClaimFinalName(name: string, expansion: string, priceArs: number, priceUsd: number): string {
  const base = [name, expansion].filter(Boolean).join(" - ");
  const prices = [];
  if (priceArs > 0) prices.push(formatClaimNameArsPrice(priceArs));
  if (priceUsd > 0) prices.push(`$${priceUsd}usd`);
  return prices.length ? `${base} - ${prices.join(" + ")}` : base;
}

function formatClaimNameArsPrice(priceArs: number): string {
  const roundedPrice = Math.round(priceArs);
  if (roundedPrice >= 10000) {
    const thousands = roundedPrice / 1000;
    const display = Number.isInteger(thousands)
      ? String(thousands)
      : thousands.toLocaleString("es-AR", { maximumFractionDigits: 1 });
    return `$${display}mil`;
  }
  return `$${roundedPrice}`;
}

async function ensureOperationalBootstrap(db: PGlite, options: OperationalDatabaseOptions): Promise<void> {
  const business = await db.query<{ id: string }>("select id from businesses where slug = $1 limit 1", [localBusinessSlug]);
  const businessId = business.rows[0]?.id || demoBusinessId;
  if (!business.rows[0]) {
    await db.query("insert into businesses (id, name, slug) values ($1, $2, $3)", [businessId, localBusinessName, localBusinessSlug]);
  }
  const role = await db.query<{ id: string }>("select id from roles where business_id = $1 and name = 'admin' limit 1", [businessId]);
  const roleId = role.rows[0]?.id || crypto.randomUUID();
  if (!role.rows[0]) {
    await db.query("insert into roles (id, business_id, name, description) values ($1, $2, 'admin', 'Administrador interno')", [roleId, businessId]);
  }
  const resellerRole = await db.query<{ id: string }>("select id from roles where business_id = $1 and name = 'reseller' limit 1", [businessId]);
  if (!resellerRole.rows[0]) {
    await db.query("insert into roles (id, business_id, name, description) values ($1, $2, 'reseller', 'Revendedor en consignacion')", [crypto.randomUUID(), businessId]);
  }
  const stockOwnerRole = await db.query<{ id: string }>("select id from roles where business_id = $1 and name = 'stock_owner' limit 1", [businessId]);
  if (!stockOwnerRole.rows[0]) {
    await db.query("insert into roles (id, business_id, name, description) values ($1, $2, 'stock_owner', 'Usuario con inventario propio')", [crypto.randomUUID(), businessId]);
  }
  const systemUser = await db.query<{ id: string }>("select id from app_users where business_id = $1 and display_name = 'Sistema local' limit 1", [businessId]);
  if (!systemUser.rows[0]) {
    const systemUserId = crypto.randomUUID();
    await db.query(`
      insert into app_users (id, business_id, display_name, email, active)
      values ($1, $2, 'Sistema local', 'sistema@local', true)
    `, [systemUserId, businessId]);
    await db.query("insert into user_roles (user_id, role_id) values ($1, $2) on conflict do nothing", [systemUserId, roleId]);
  }
  if (options.adminEmail && options.adminPassword) {
    const existing = await db.query<{ id: string }>("select id from app_users where business_id = $1 and lower(email) = lower($2) limit 1", [businessId, options.adminEmail]);
    const userId = existing.rows[0]?.id || crypto.randomUUID();
    const passwordHash = hashPassword(options.adminPassword);
    if (existing.rows[0]) {
      await db.query("update app_users set password_hash = $1, active = true where id = $2", [passwordHash, userId]);
    } else {
      await db.query(`
        insert into app_users (id, business_id, display_name, email, password_hash)
        values ($1, $2, $3, $4, $5)
      `, [userId, businessId, options.adminName || "Admin UltimoTurno", options.adminEmail, passwordHash]);
      await db.query("insert into user_roles (user_id, role_id) values ($1, $2) on conflict do nothing", [userId, roleId]);
    }
  }
}

async function runOperationalMigrations(db: PGlite): Promise<void> {
  await db.exec(`
    create table if not exists schema_migrations (
      file_name text primary key,
      applied_at timestamptz not null default now()
    )
  `);
  for (const file of migrationFiles) {
    const applied = await db.query<{ file_name: string }>("select file_name from schema_migrations where file_name = $1", [file]);
    if (applied.rows[0]) continue;
    await db.exec(await readSql(`migrations/${file}`));
    await db.query("insert into schema_migrations (file_name) values ($1)", [file]);
  }
}

async function findStockBySku(db: PGlite, businessId: string, sku: string): Promise<DbStockRow | null> {
  const stock = await listStockInternal(db, businessId);
  return stock.items.find((item) => item.sku.toLowerCase() === sku.trim().toLowerCase()) || null;
}

function validateInventoryInput(input: UpsertInventoryInput): void {
  if (input.cardTypeOverride != null && input.cardTypeOverride !== '' && !isCardType(input.cardTypeOverride)) throw new Error('Tipo de carta invalido.');
  if (input.purchaseCost != null && (!Number.isFinite(input.purchaseCost) || input.purchaseCost < 0)) throw new Error("El costo debe ser positivo o quedar vacio.");
  if (input.purchaseCurrency && !["ARS", "USD"].includes(input.purchaseCurrency)) throw new Error("Moneda de compra invalida.");
  if (!input.name?.trim()) throw new Error("El nombre es obligatorio");
  if (!input.expansion?.trim()) throw new Error("La expansion es obligatoria");
  if (!input.language?.trim()) throw new Error("El idioma es obligatorio");
  if (!input.condition?.trim() && !input.gradingCompany?.trim() && !input.grade?.trim()) throw new Error("La condicion es obligatoria");
  if (!input.finish?.trim()) throw new Error("El acabado es obligatorio");
  if (!Number.isInteger(input.quantityOnHand) || input.quantityOnHand < 0) throw new Error("La cantidad total debe ser un entero mayor o igual a cero");
  if ((input.quantityReserved || 0) > input.quantityOnHand) throw new Error("La cantidad reservada no puede superar el total");
}

function normalizeSalePriceArs(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return minimumSalePriceArs;
  return Math.max(minimumSalePriceArs, Math.ceil(value / 100) * 100);
}

function buildSku(input: UpsertInventoryInput): string {
  return [input.name, input.expansion, input.number, input.language, input.gradingCompany || input.condition, input.grade, input.finish]
    .map((part) => String(part || "").trim().slice(0, 12).replace(/[^a-z0-9]+/gi, "").toUpperCase())
    .filter(Boolean)
    .join("-");
}

async function writeAudit(db: PGlite, actor: AuthenticatedUser, action: string, entityType: string, entityId: string, beforeData: unknown, afterData: unknown): Promise<void> {
  await db.query(`
    insert into audit_log (id, business_id, actor_user_id, action, entity_type, entity_id, before_data, after_data)
    values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb)
  `, [crypto.randomUUID(), actor.businessId, actor.id, action, entityType, entityId, JSON.stringify(beforeData || null), JSON.stringify(afterData || null)]);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.pbkdf2Sync(password, salt, 120000, 32, "sha256").toString("hex");
  return `pbkdf2_sha256$120000$${salt}$${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [algorithm, iterationsText, salt, hash] = stored.split("$");
  if (algorithm !== "pbkdf2_sha256" || !iterationsText || !salt || !hash) return false;
  const next = crypto.pbkdf2Sync(password, salt, Number(iterationsText), 32, "sha256").toString("hex");
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(next, "hex"));
}

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function parseSnapshotCsv(csvText: string): Array<UpsertInventoryInput & { rowNumber: number }> {
  const records = parse(csvText, {
    bom: true,
    delimiter: detectSnapshotCsvDelimiter(csvText),
    skip_empty_lines: true,
    relax_column_count: true,
    relax_quotes: true,
    trim: true
  }) as string[][];
  if (records.length < 2) throw new Error("El archivo debe tener encabezados y al menos una fila");
  const headerIndex = findSnapshotHeaderIndex(records);
  if (headerIndex < 0) throw new Error("No encontre encabezados reconocibles. Para MonPrice necesito Name, Number, Set y Count.");
  const headers = records[headerIndex].map(normalizeSnapshotHeader);
  const index = new Map(headers.map((header, position) => [header, position]));
  return records.slice(headerIndex + 1).map((cells, indexInFile) => {
    const get = (...names: string[]) => getSnapshotCell(cells, index, names);
    const quantity = parseImportNumber(get("quantityonhand", "quantity", "cantidad", "count", "stock", "qty", "cantidadobservada", "owned", "have"));
    const reserved = parseImportNumber(get("quantityreserved", "reserved", "reservadas", "reservado", "cantidadreservada"));
    const priceArs = parseImportNumber(get("pricears", "price_ars", "precioars", "precio", "precioarsfinal", "preciofinalars", "preciofinal"));
    const presentation = get("type", "tipo", "presentation", "presentacion", "varianttype", "tipoproducto", "producttype");
    const reverseHolo = get("reverseholo", "reverse_holo", "reverse", "reverso");
    const rawFinish = get("finish", "acabado", "finishtype", "finish_type", "printing", "variant", "foil", "holo", "foiltype") || reverseHolo;
    const gradingText = [
      get("gradingcompany", "grading_company", "grader", "empresa_grading", "empresagrading", "empresa_certificadora"),
      get("grade", "gradinggrade", "grading_grade", "nota_grading", "notagrading", "calificacion"),
      presentation
    ].join(" ");
    const inferredGrading = inferSnapshotGrading(gradingText);
    const gradingCompany = get("gradingcompany", "grading_company", "grader", "empresa_grading", "empresagrading", "empresa_certificadora") || inferredGrading.company;
    const grade = get("grade", "gradinggrade", "grading_grade", "nota_grading", "notagrading", "calificacion") || inferredGrading.grade;
    const gradingCert = get("gradingcert", "grading_cert", "cert", "certificado", "certificacion", "certnumber", "certificadonumero");
    const tags = get("tags", "categorias", "categoria", "category", "categories");
    const rawLanguage = get("language", "idioma", "lang");
    const rawName = get("name", "nombre", "cardname", "nombrecarta", "productname", "nombrepc", "card", "title");
    const averageUsd = parseImportNumber(get("priceusd", "price_usd", "preciousd", "averageprice", "scanneraverageusd", "scanneravgusd", "avgprice", "avg", "marketprice", "usdprice"));
    return {
      rowNumber: headerIndex + indexInFile + 2,
      mobileEntryId: get("mobileEntryId"),
      sku: get("sku", "identificador", "idlocal"),
      name: rawName,
      expansion: get("expansion", "set", "setname", "edition", "edicion", "coleccion", "expansionpc"),
      number: get("number", "numero", "cardnumber", "numerocarta", "#", "numeropc", "no"),
      imageUrl: get("imageurl", "image_url", "imagen", "imagenurl", "photo", "photourl"),
      priceChartingId: get("pricechartingid", "pricecharting_id", "pcid", "idpricecharting", "pricechartingproductid"),
      priceChartingUrl: get("pricechartingurl", "pricecharting_url", "pcurl", "linkpricecharting", "pricechartinglink"),
      monPriceId: get("monpriceid", "monprice_id", "scannerid", "scanid", "id"),
      language: normalizeImportLanguage(rawLanguage, rawName),
      condition: gradingCompany || grade ? "GRADED" : get("condition", "condicion") || "NM",
      finish: normalizeImportFinish(rawFinish),
      gradingCompany,
      grade,
      gradingCert,
      location: get("location", "ubicacion"),
      intakeBatch: get("intakebatch", "batch", "lote", "loteingreso", "loteinventario"),
      inventoryStatus: get("inventorystatus", "status", "estado", "estadoinventario"),
      quantityOnHand: quantity ?? 0,
      quantityReserved: reserved ?? 0,
      priceArs: priceArs ?? 0,
      priceUsd: averageUsd ?? null,
      notes: get("notes", "notas") || buildMonPriceNotes({
        series: get("series", "serie"),
        rarity: get("rarity", "rareza"),
        averageUsd
      }),
      ...(tags || get("rarity", "rareza") ? { tags: [tags, get("rarity", "rareza")].filter(Boolean).join(", ") } : {})
    };
  }).filter((row) => row.name || row.expansion || row.number || row.sku);
}

function detectSnapshotCsvDelimiter(csvText: string): "," | ";" {
  const candidateLines = String(csvText || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 12);
  for (const line of candidateLines) {
    const semicolons = countCsvDelimiterOutsideQuotes(line, ";");
    const commas = countCsvDelimiterOutsideQuotes(line, ",");
    if (semicolons >= 3 || commas >= 3) return semicolons > commas ? ";" : ",";
  }
  const semicolonTotal = candidateLines.reduce((sum, line) => sum + countCsvDelimiterOutsideQuotes(line, ";"), 0);
  const commaTotal = candidateLines.reduce((sum, line) => sum + countCsvDelimiterOutsideQuotes(line, ","), 0);
  return semicolonTotal > commaTotal ? ";" : ",";
}

function countCsvDelimiterOutsideQuotes(line: string, delimiter: "," | ";"): number {
  let count = 0;
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') index += 1;
      else quoted = !quoted;
    } else if (!quoted && char === delimiter) {
      count += 1;
    }
  }
  return count;
}

function findSnapshotHeaderIndex(records: string[][]): number {
  return records.findIndex((record) => {
    const headers = new Set(record.map(normalizeSnapshotHeader));
    const hasName = ["name", "nombre", "cardname", "nombrecarta", "productname", "card", "title"].some((name) => headers.has(name));
    const hasExpansion = ["expansion", "set", "setname", "edition", "edicion", "coleccion"].some((name) => headers.has(name));
    const hasNumber = ["number", "numero", "cardnumber", "numerocarta", "#", "no"].some((name) => headers.has(name));
    const hasQuantity = ["quantityonhand", "quantity", "cantidad", "count", "stock", "qty", "cantidadobservada"].some((name) => headers.has(name));
    const hasSku = headers.has("sku") || headers.has("identificador") || headers.has("idlocal");
    return (hasName && hasExpansion && hasQuantity) || (hasName && hasNumber && hasQuantity) || (hasSku && hasQuantity);
  });
}

function normalizeImportLanguage(value: string, name = ""): string {
  const normalized = normalizeImportText(value);
  if (["jp", "jpn", "ja", "japanese", "japon", "japones"].includes(normalized) || /[\u3040-\u30ff]/.test(name)) return "JP";
  if (["cn", "zh", "chs", "cht", "chinese", "china", "chino"].includes(normalized) || /[\u3400-\u9fff]/.test(name)) return "CN";
  if (["kr", "kor", "ko", "korean", "coreano"].includes(normalized)) return "JP";
  if (["en", "eng", "english", "ingles"].includes(normalized)) return "EN";
  if (["es", "spa", "spanish", "espanol"].includes(normalized)) return "ES";
  return String(value || "EN").trim().toUpperCase() || "EN";
}

function normalizeImportFinish(value: string): string {
  const normalized = normalizeFinishText(value);
  if (!normalized || ["no", "false", "0", "normal", "regular", "standard", "non holo", "nonholo"].includes(normalized)) return "normal";
  if (["yes", "true", "1"].includes(normalized)) return "reverse";
  if (normalized === "masterball") return "master ball";
  if (normalized === "pokeball") return "poke ball";
  return String(value || "normal").trim() || "normal";
}

function buildMonPriceNotes(input: { series: string; rarity: string; averageUsd?: number }): string {
  const details = [
    input.series ? `Serie MonPrice: ${input.series}` : "",
    input.rarity ? `Rareza MonPrice: ${input.rarity}` : "",
    input.averageUsd ? `Precio promedio scanner USD: ${input.averageUsd}` : ""
  ].filter(Boolean);
  return details.join(" | ");
}

function getSnapshotCell(row: string[], index: Map<string, number>, names: string[]): string {
  for (const name of names) {
    const position = index.get(normalizeSnapshotHeader(name));
    if (position !== undefined) return String(row[position] || "").trim();
  }
  return "";
}

function normalizeSnapshotHeader(value: string): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9#]+/g, "");
}

function parseImportNumber(value: string): number | undefined {
  const raw = String(value || "").trim();
  if (!raw) return undefined;
  let clean = raw.replace(/[^\d,.-]/g, "");
  if (!clean) return undefined;
  if (clean.includes(",") && clean.includes(".")) clean = clean.replace(/\./g, "").replace(",", ".");
  else if (clean.includes(",")) clean = clean.replace(",", ".");
  const parsed = Number(clean);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function inferSnapshotGrading(value: string): { company: string; grade: string } {
  const raw = String(value || "").trim().toUpperCase();
  if (!raw) return { company: "", grade: "" };
  const company = raw.match(/\b(PSA|BGS|CGC|SGC)\b/)?.[1] || "";
  const grade = raw.match(/\b(?:PSA|BGS|CGC|SGC)?\s*(10|9(?:\.5)?|8(?:\.5)?|7(?:\.5)?|6(?:\.5)?|5(?:\.5)?|4(?:\.5)?|3(?:\.5)?|2(?:\.5)?|1(?:\.5)?)\b/)?.[1] || "";
  if (!company && !/\bGRADED\b|\bGRADING\b|\bCERTIFICAD[AO]\b/.test(raw)) return { company: "", grade: "" };
  return { company, grade };
}

function validateSnapshotRow(row: UpsertInventoryInput): string[] {
  const warnings: string[] = [];
  try {
    validateInventoryInput(row);
  } catch (error) {
    warnings.push(error instanceof Error ? error.message : String(error));
  }
  if (row.priceArs !== undefined && row.priceArs < 0) warnings.push("Precio ARS invalido");
  return warnings;
}

function normalizeInventoryStatus(value: string | undefined): string {
  const normalized = normalizeImportText(String(value || ""));
  if (["no venta", "noventa", "not for sale", "nfs"].includes(normalized)) return "not_for_sale";
  if (["para revisar", "revision", "revisar", "review", "pending_review"].includes(normalized)) return "review";
  if (["sin precio", "sinprecio", "missing price", "missing_price"].includes(normalized)) return "missing_price";
  if (["sin imagen", "sinimagen", "missing image", "missing_image"].includes(normalized)) return "missing_image";
  if (["lote pendiente", "pendiente", "pending", "pending_intake"].includes(normalized)) return "pending_intake";
  if (["reservada", "reservado", "reserved"].includes(normalized)) return "reserved";
  return "available";
}

function normalizeInventoryTags(value: string): string {
  const seen = new Set<string>();
  return String(value || "")
    .split(/[,;|]/)
    .map((tag) => tag.trim().toLowerCase().replace(/\s+/g, " "))
    .filter(Boolean)
    .filter((tag) => {
      if (seen.has(tag)) return false;
      seen.add(tag);
      return true;
    })
    .join(", ");
}

function optionalNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const next = Number(value);
  return Number.isFinite(next) ? next : undefined;
}

function mapUnifiedCatalogRow(row: Record<string, unknown>): UnifiedCatalogEntry {
  const priceChartingUrl = String(row.pricecharting_url || "");
  const productName = String(row.product_name || "");
  const priceChartingPriceUsd = optionalNumber(row.pricecharting_price_usd) ?? null;
  return {
    catalogId: String(row.catalog_id || row.pricecharting_id || ""),
    priceChartingId: String(row.pricecharting_id || ""),
    tcgplayerProductId: String(row.tcgplayer_product_id || ""),
    canonicalUrl: priceChartingUrl,
    sourceUrl: priceChartingUrl,
    priceChartingUrl,
    tcgplayerUrl: String(row.tcgplayer_url || ""),
    productName,
    normalizedName: String(row.normalized_name || ""),
    expansionName: String(row.expansion_name || ""),
    normalizedExpansion: String(row.normalized_expansion || ""),
    cardNumber: String(row.card_number || ""),
    languageGroup: inferLanguageGroup(String(row.expansion_name || ""), productName, priceChartingUrl, String(row.language_group || "")),
    finish: inferFinishFromPriceChartingName(productName, priceChartingUrl),
    loosePriceUsd: priceChartingPriceUsd,
    priceChartingPriceUsd,
    tcgplayerPriceUsd: optionalNumber(row.tcgplayer_price_usd) ?? null,
    tcgplayerSubtype: String(row.tcgplayer_subtype || ""),
    imageUrl: String(row.image_url || ""),
    hasImage: Boolean(row.has_image),
    hasPriceChartingPrice: Boolean(row.has_pricecharting_price),
    hasTcgplayerPrice: Boolean(row.has_tcgplayer_price),
    searchKey: String(row.search_key || ""),
    importedAt: String(row.imported_at || ""),
    updatedAt: String(row.updated_at || "")
  };
}

function parseSearchQuery(value: string): { raw: string; rawLike: string; tokens: string[]; textTokens: string[]; numberTokens: string[] } {
  const raw = normalizeImportText(value);
  const tokens = raw.split(" ").filter((token) => token && token !== "s");
  const isCardNumberToken = (token: string) => /^[0-9]+[a-z]?(?:\/[0-9]+[a-z]?)?$/i.test(token.replace(/^#/, ""));
  const numberTokens = [...new Set(tokens
    .filter(isCardNumberToken)
    .map((token) => token.replace(/^#/, "").split("/")[0].replace(/^0+([0-9])/, "$1")))].slice(0, 1);
  const textTokens = [...new Set(tokens.filter((token) => !isCardNumberToken(token)))];
  return { raw, rawLike: `%${raw}%`, tokens, textTokens, numberTokens };
}

function searchTokenVariants(token: string): string[] {
  const variants = new Set([token]);
  if (token.endsWith("ies") && token.length > 4) variants.add(`${token.slice(0, -3)}y`);
  if (token.endsWith("s") && token.length > 3) variants.add(token.slice(0, -1));
  return [...variants];
}

function textIncludesSearchToken(value: string, token: string): boolean {
  return searchTokenVariants(token).some((variant) => value.includes(variant));
}

function wordsIncludeSearchToken(value: string, token: string): boolean {
  const words = new Set(value.split(" ").filter(Boolean));
  return searchTokenVariants(token).some((variant) => words.has(variant));
}

function scorePriceChartingSearchRow(row: Record<string, unknown>, query: ReturnType<typeof parseSearchQuery>): number {
  if (!query.tokens.length) return 1;
  const name = normalizeImportText(String(row.product_name || row.normalized_name || ""));
  const expansion = normalizeImportText(String(row.expansion_name || row.normalized_expansion || ""));
  const searchKey = normalizeImportText(String(row.search_key || ""));
  const id = normalizeImportText(String(row.pricecharting_id || ""));
  const cardNumber = primaryImportCardNumber(String(row.card_number || ""));
  let score = 0;
  for (const token of query.textTokens) {
    if (wordsIncludeSearchToken(name, token)) score += 45;
    else if (textIncludesSearchToken(name, token)) score += 32;
    else if (wordsIncludeSearchToken(expansion, token)) score += 18;
    else if (textIncludesSearchToken(expansion, token)) score += 12;
    else if (textIncludesSearchToken(searchKey, token) || id.includes(token)) score += 6;
    else return 0;
  }
  for (const token of query.numberTokens) {
    if (cardNumber === token) score += 70;
    else if (cardNumber.includes(token)) score += 12;
    else if (id.includes(token)) score += 4;
    else return 0;
  }
  if (query.raw && searchKey.includes(query.raw)) score += 8;
  return score;
}

function parseIdentifiers(value: unknown): Array<{ source: string; externalId: string; url?: string }> {
  const raw = typeof value === "string" ? JSON.parse(value) : value;
  return Array.isArray(raw) ? raw.map((item) => ({
    source: String(item.source || ""),
    externalId: String(item.externalId || ""),
    url: item.url ? String(item.url) : undefined
  })).filter((item) => item.externalId) : [];
}

function mapCardIndexRow(row: Record<string, unknown>): CardIndexEntry {
  return {
    id: String(row.id || ""),
    priceChartingId: String(row.pricecharting_id || ""),
    canonicalName: String(row.canonical_name || ""),
    canonicalExpansion: String(row.canonical_expansion || ""),
    cardNumber: String(row.card_number || ""),
    languageGroup: inferLanguageGroup(String(row.canonical_expansion || ""), String(row.canonical_name || ""), String(row.pricecharting_url || ""), String(row.language_group || "")),
    priceChartingUrl: String(row.pricecharting_url || ""),
    tcgplayerProductId: String(row.tcgplayer_product_id || ""),
    tcgplayerUrl: String(row.tcgplayer_url || ""),
    tcgplayerImageUrl: String(row.tcgplayer_image_url || ""),
    coolstuffUrl: String(row.coolstuff_url || ""),
    imageUrl: String(row.image_url || ""),
    imageSource: String(row.image_source || ""),
    matchConfidence: Number(row.match_confidence || 0),
    matchStatus: String(row.match_status || "pricecharting_only") as CardIndexEntry["matchStatus"],
    reviewStatus: String(row.review_status || "pending") as CardIndexEntry["reviewStatus"],
    reviewNote: String(row.review_note || ""),
    evidence: parseJsonObject(row.evidence_json),
    updatedAt: String(row.updated_at || ""),
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : undefined
  };
}

function normalizeLanguageGroupFilter(value: string): LanguageGroup | "all" {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "english" || normalized === "chinese" || normalized === "japanese") return normalized;
  return "all";
}

function buildCardIndexLookup(entries: CardIndexEntry[]): { byNumber: Map<string, CardIndexEntry[]> } {
  const byNumber = new Map<string, CardIndexEntry[]>();
  for (const entry of entries) {
    const number = normalizeCardIndexNumber(entry.cardNumber);
    if (!number) continue;
    const current = byNumber.get(number) || [];
    current.push(entry);
    byNumber.set(number, current);
  }
  return { byNumber };
}

function cardIndexTcgCandidatePreference(entry: CardIndexEntry): number {
  return (entry.priceChartingId.startsWith("tcgcsv-") ? 0 : 4)
    + (entry.tcgplayerProductId ? 0 : 2)
    + (entry.canonicalName.includes("[") ? 0 : 1);
}

function scoreTcgCsvCardIndexMatch(
  entry: CardIndexEntry,
  product: TcgCsvProductInput,
  group: TcgCsvGroupInput,
  number: string
): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;
  if (normalizeCardIndexNumber(entry.cardNumber) === normalizeCardIndexNumber(number)) {
    score += 38;
    reasons.push("numero");
  }

  const entryName = normalizeCardIndexName(entry.canonicalName);
  const productName = normalizeCardIndexName(String(product.cleanName || product.name || ""));
  if (entryName && productName) {
    if (entryName === productName) {
      score += 34;
      reasons.push("nombre exacto");
    } else if (entryName.includes(productName) || productName.includes(entryName)) {
      score += 24;
      reasons.push("nombre contenido");
    } else if (nameTokenOverlap(entryName, productName) >= 0.72) {
      score += 18;
      reasons.push("nombre similar");
    } else {
      score -= 20;
    }
  }

  const entryExpansion = normalizeCardIndexExpansion(entry.canonicalExpansion);
  const groupName = normalizeCardIndexExpansion(String(group.name || ""));
  const groupAbbreviation = normalizeCardIndexExpansion(String(group.abbreviation || ""));
  if (entryExpansion && groupName) {
    if (entryExpansion === groupName || groupName.endsWith(entryExpansion) || entryExpansion.endsWith(groupName)) {
      score += 26;
      reasons.push("set");
    } else if (groupAbbreviation && (entryExpansion === groupAbbreviation || groupName.includes(entryExpansion))) {
      score += 18;
      reasons.push("set abreviado");
    } else if (nameTokenOverlap(entryExpansion, groupName) >= 0.6) {
      score += 12;
      reasons.push("set similar");
    } else {
      score -= 16;
    }
  }

  const entryVariant = detectIndexVariant(entry.canonicalName);
  const tcgVariant = normalizeImportText(tcgCsvExtendedValue(product, "Printing", "Variant", "Finish", "Rarity"));
  if (entryVariant && tcgVariant && tcgVariant.includes(entryVariant)) {
    score += 6;
    reasons.push("variante");
  }

  return { score: Math.max(0, Math.min(100, score)), reasons };
}

async function upsertCardIndexTcgplayerLink(db: PGlite, cardIndexId: string, input: {
  product: TcgCsvProductInput;
  group: TcgCsvGroupInput;
  number: string;
  confidence: number;
  matchStatus: CardIndexEntry["matchStatus"];
  reasons: string[];
}): Promise<void> {
  const productId = String(input.product.productId || "").trim();
  const productUrl = String(input.product.url || "").trim();
  const imageUrl = upgradeTcgplayerImageUrl(String(input.product.imageUrl || "").trim());
  const rawName = String(input.product.name || input.product.cleanName || "").trim();
  const rawExpansion = String(input.group.name || "").trim();
  const evidence = {
    source: "tcgcsv",
    groupId: String(input.group.groupId || ""),
    groupName: rawExpansion,
    groupAbbreviation: String(input.group.abbreviation || ""),
    reasons: input.reasons,
    extendedData: input.product.extendedData || []
  };

  await db.query(`
    update card_index_entries
    set
      tcgplayer_product_id = case when $7 = 'conflict' then tcgplayer_product_id else $2 end,
      tcgplayer_url = case when $7 = 'conflict' then tcgplayer_url else $3 end,
      tcgplayer_image_url = case when $7 = 'conflict' then tcgplayer_image_url else $4 end,
      image_url = case
        when coalesce(image_url, '') <> '' then image_url
        when $7 = 'conflict' then image_url
        else $4
      end,
      image_source = case
        when coalesce(image_url, '') <> '' then image_source
        when $7 = 'conflict' then image_source
        when $4 <> '' then 'tcgplayer'
        else image_source
      end,
      match_confidence = greatest(match_confidence, $5),
      match_status = case
        when match_status = 'manual' then match_status
        when $7 = 'conflict' then 'conflict'
        when $5 > match_confidence then $7
        else match_status
      end,
      evidence_json = $6::jsonb,
      updated_at = now(),
      last_verified_at = now()
    where id = $1
  `, [cardIndexId, productId, productUrl, imageUrl, input.confidence, JSON.stringify(evidence), input.matchStatus]);

  await db.query(`
    insert into card_source_links (
      id, card_index_id, source, external_id, url, raw_name, raw_expansion, raw_number,
      raw_variant, image_url, confidence, evidence_json, created_at, updated_at
    ) values ($1, $2, 'tcgplayer', $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, now(), now())
    on conflict (card_index_id, source) do update set
      external_id = excluded.external_id,
      url = excluded.url,
      raw_name = excluded.raw_name,
      raw_expansion = excluded.raw_expansion,
      raw_number = excluded.raw_number,
      raw_variant = excluded.raw_variant,
      image_url = excluded.image_url,
      confidence = excluded.confidence,
      evidence_json = excluded.evidence_json,
      updated_at = now()
  `, [
    crypto.randomUUID(),
    cardIndexId,
    productId,
    productUrl,
    rawName,
    rawExpansion,
    input.number,
    tcgCsvExtendedValue(input.product, "Printing", "Variant", "Finish"),
    imageUrl,
    input.confidence,
    JSON.stringify(evidence)
  ]);
}

async function upsertPriceChartingSourceLinks(db: PGlite, rows: Record<string, unknown>[]): Promise<void> {
  const ids = rows.map((row) => String(row.pricecharting_id || "")).filter(Boolean);
  if (!ids.length) return;
  const placeholders = ids.map((_, index) => `$${index + 1}`).join(", ");
  const existing = await db.query<Record<string, unknown>>(`
    select id, pricecharting_id, pricecharting_url, canonical_name, canonical_expansion,
      card_number, pricecharting_image_url
    from card_index_entries
    where pricecharting_id in (${placeholders})
  `, ids);
  for (const row of existing.rows) {
    await db.query(`
      insert into card_source_links (
        id, card_index_id, source, external_id, url, raw_name, raw_expansion, raw_number,
        image_url, confidence, evidence_json, created_at, updated_at
      ) values ($1, $2, 'pricecharting', $3, $4, $5, $6, $7, $8, 100, $9::jsonb, now(), now())
      on conflict (card_index_id, source) do update set
        external_id = excluded.external_id,
        url = excluded.url,
        raw_name = excluded.raw_name,
        raw_expansion = excluded.raw_expansion,
        raw_number = excluded.raw_number,
        image_url = excluded.image_url,
        confidence = excluded.confidence,
        evidence_json = excluded.evidence_json,
        updated_at = now()
    `, [
      crypto.randomUUID(),
      String(row.id || ""),
      String(row.pricecharting_id || ""),
      String(row.pricecharting_url || ""),
      String(row.canonical_name || ""),
      String(row.canonical_expansion || ""),
      String(row.card_number || ""),
      String(row.pricecharting_image_url || ""),
      JSON.stringify({ source: "pricecharting_cache" })
    ]);
  }
}

function tcgCsvExtendedValue(product: TcgCsvProductInput, ...names: string[]): string {
  const wanted = new Set(names.map((name) => normalizeImportText(name)));
  for (const item of product.extendedData || []) {
    const keys = [item.name, item.displayName].map((value) => normalizeImportText(String(value || "")));
    if (keys.some((key) => wanted.has(key))) return String(item.value || "").trim();
  }
  return "";
}

function normalizeCardIndexNumber(value: string): string {
  return primaryImportCardNumber(value).replace(/^0+([0-9])/, "$1");
}

function normalizeCardIndexName(value: string): string {
  return normalizeImportText(value)
    .replace(/\b(reverse holo|reverse|holofoil|holo|foil|normal|unlimited|1st edition|first edition|cosmos|master ball|poke ball|pokeball|masterball)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeCardIndexExpansion(value: string): string {
  return normalizeImportText(value)
    .replace(/^pokemon\s+/, "")
    .replace(/^[a-z]{1,4}\d{0,3}\s+/, "")
    .replace(/^[a-z]{1,4}\d{0,3}\s*:\s*/, "")
    .replace(/\b(scarlet violet|sword shield|sun moon|xy|black white)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function nameTokenOverlap(left: string, right: string): number {
  const leftTokens = new Set(left.split(" ").filter(Boolean));
  const rightTokens = new Set(right.split(" ").filter(Boolean));
  if (!leftTokens.size || !rightTokens.size) return 0;
  let shared = 0;
  for (const token of leftTokens) {
    if (rightTokens.has(token)) shared++;
  }
  return shared / Math.max(leftTokens.size, rightTokens.size);
}

function detectIndexVariant(value: string): string {
  const text = normalizeImportText(value);
  if (text.includes("reverse holo")) return "reverse";
  if (text.includes("holofoil") || text.includes("holo")) return "holo";
  if (text.includes("1st edition") || text.includes("first edition")) return "1st edition";
  if (text.includes("master ball")) return "master ball";
  if (text.includes("poke ball") || text.includes("pokeball")) return "poke ball";
  return "";
}

function upgradeTcgplayerImageUrl(value: string): string {
  return value.replace(/_200w(?=\.(?:jpg|jpeg|png|webp)(?:$|\?))/i, "_in_1000x1000");
}

function imageSourceForIndex(value: string): string {
  if (value.startsWith("/pricecharting-images/")) return "local";
  if (value.includes("tcgplayer")) return "tcgplayer";
  if (value.includes("pokemontcg")) return "pokemontcg";
  if (value.includes("tcgdex")) return "tcgdex";
  if (value.includes("pricecharting") || value.includes("storage.googleapis.com")) return "pricecharting";
  return value ? "external" : "";
}

function parseStringArray(value: unknown): string[] {
  const raw = typeof value === "string" ? JSON.parse(value) : value;
  return Array.isArray(raw) ? raw.map((item) => String(item)).filter(Boolean) : [];
}

function parseJsonObject(value: unknown): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === "string") return JSON.parse(value) as Record<string, unknown>;
  if (typeof value === "object") return value as Record<string, unknown>;
  return {};
}

export type StockImageReviewItem = {
  inventoryItemId: string;
  productName: string;
  expansion: string;
  cardNumber: string;
  language: string;
  condition: string;
  productId: string;
  hasProductImage: boolean;
  priceChartingId: string;
  priceChartingName: string;
  priceChartingExpansion: string;
  priceChartingNumber: string;
  pcPublicUrl: string;
  pcSourceUrl: string;
  pcCanonicalUrl: string;
  pcImageUrl: string;
  imageSource: string;
  matchCriteria: string;
  quantityOnHand: number;
  availableQuantity: number;
  sku: string;
};

export async function listStockImageReview(db: PGlite, businessId: string): Promise<StockImageReviewItem[]> {
  const result = await db.query<Record<string, unknown>>(`
    select
      ii.id as inventory_item_id,
      cp.id as product_id,
      cp.name as product_name,
      cp.expansion,
      cp.card_number,
      v.language,
      v.condition,
      ii.quantity_on_hand,
      (ii.quantity_on_hand - ii.quantity_reserved) as available_quantity,
      ii.sku,
      cp.image_url as product_image_url,
      coalesce(exi.external_id, '') as pricecharting_id,
      pce.product_name as pc_product_name,
      pce.expansion_name as pc_expansion_name,
      pce.card_number as pc_card_number,
      coalesce(nullif(pic.public_url, ''), nullif(pic.source_image_url, ''), '') as pc_public_url,
      coalesce(pic.source_image_url, pce.image_url, '') as pc_image_url,
      pic.status as pic_status,
      pic.source_image_url as pic_source_url
    from inventory_items ii
    join card_products cp on cp.id = ii.product_id
    join card_variants v on v.id = ii.variant_id
    left join external_identifiers exi on exi.product_id = cp.id and exi.source_id in (
      select id from external_sources where name = 'pricecharting'
    )
    left join pricecharting_cache_entries pce on pce.pricecharting_id = coalesce(exi.external_id, '')
    left join pricecharting_image_cache pic on pic.pricecharting_id = coalesce(exi.external_id, '')
    where ii.business_id = $1 and ii.active = true
    order by cp.name, v.language, v.condition
  `, [businessId]);

  return result.rows.map((row) => {
    const productName = String(row.product_name || "");
    const language = String(row.language || "");
    const condition = String(row.condition || "");
    const expansion = String(row.expansion || "");
    const cardNumber = String(row.card_number || "");
    const pcPriceChartingId = String(row.pricecharting_id || "");
    const pcName = String(row.pc_product_name || "");
    const pcExpansion = String(row.pc_expansion_name || "");
    const pcNumber = String(row.pc_card_number || "");
    const pcPublicUrl = String(row.pc_public_url || "");
    const pcImageUrl = String(row.pc_image_url || "");
    const picStatus = String(row.pic_status || "");
    const picSourceUrl = String(row.pic_source_url || "");

    const hasProductImage = !!String(row.product_image_url || "").trim();
    const pcHasPublic = !!pcPublicUrl;
    const pcHasSource = !!picSourceUrl;
    const pcHasCache = !!pcImageUrl;

    let imageSource = "Sin imagen";
    let matchCriteria = "Sin match PC";

    if (picStatus === "downloaded") {
      matchCriteria = "Match por PC ID";
      if (picSourceUrl.startsWith("pokemontcg:")) {
        imageSource = "PokemonTCG (via PC)";
      } else if (picSourceUrl.startsWith("tcgdex:")) {
        imageSource = "TCGdex (via PC)";
      } else if (picSourceUrl.includes("pricecharting.com") || picSourceUrl.includes("pricecharting-storage")) {
        imageSource = "PriceCharting direct/HTML";
      } else if (picSourceUrl) {
        imageSource = "Fuente externa";
      } else {
        imageSource = "PrecioCharting local";
      }
    } else if (pcHasPublic && !picSourceUrl) {
      imageSource = "PC cache URL";
      if (pcPriceChartingId) matchCriteria = "Match por ID";
    } else if (pcHasSource) {
      if (picSourceUrl.startsWith("pokemontcg:")) {
        imageSource = "PokemonTCG URL";
        matchCriteria = "Match por PC ID";
      } else if (picSourceUrl.startsWith("tcgdex:")) {
        imageSource = "TCGdex URL";
        matchCriteria = "Match por PC ID";
      } else {
        imageSource = "Fuente externa URL";
        if (pcPriceChartingId) matchCriteria = "Match por PC ID";
      }
    } else if (hasProductImage) {
      imageSource = "Imagen manual/upload";
    } else if (pcHasCache) {
      imageSource = "PC cache fallback";
      if (pcPriceChartingId) matchCriteria = "Match por PC ID";
    }

    if (picStatus === "downloaded" && !!picSourceUrl && pcPriceChartingId && !matchCriteria.includes("PC ID")) {
      matchCriteria = "Match por PC ID";
    }
    if (picStatus === "url_found" && matchCriteria === "Sin match PC") {
      matchCriteria = "Match por PC ID";
    }

    return {
      inventoryItemId: String(row.inventory_item_id),
      productName,
      expansion,
      cardNumber: cardNumber || undefined,
      language,
      condition,
      productId: String(row.product_id),
      hasProductImage,
      priceChartingId: pcPriceChartingId || "",
      priceChartingName: pcName || productName,
      priceChartingExpansion: pcExpansion || expansion,
      priceChartingNumber: pcNumber || cardNumber,
      pcPublicUrl,
      pcSourceUrl: picSourceUrl || pcImageUrl || "",
      pcCanonicalUrl: pcPublicUrl || picSourceUrl || "",
      pcImageUrl: pcPublicUrl || picSourceUrl || pcImageUrl || "",
      imageSource,
      matchCriteria,
      quantityOnHand: Number(row.quantity_on_hand) || 0,
      availableQuantity: Number(row.available_quantity) || 0,
      sku: String(row.sku || "")
    } as StockImageReviewItem;
  }).filter((item) => {
    return item.hasProductImage || item.pcPublicUrl || item.pcSourceUrl || item.pcImageUrl || item.priceChartingId;
  });
}

export type ImageCatalogEntry = {
  priceChartingId: string;
  productName: string;
  expansionName: string;
  cardNumber: string;
  loosePriceUsd: number | null;
  canonicalUrl: string;
  imageUrl: string;
  sourceImageUrl: string;
  publicUrl: string;
  status: string;
  sourceImageFound: boolean;
  downloadedLocally: boolean;
  bytesDownloaded: number;
  imageBytes: number | null;
  attempts: number;
  errorMessage: string;
  lastAttemptAt?: string;
  downloadedAt?: string;
  importedAt: string;
  lastAttemptRelative: string;
  statusColor: string;
  sourceLabel: string;
};

export async function listPriceChartingImageCatalog(db: PGlite): Promise<ImageCatalogEntry[]> {
  const result = await db.query<Record<string, unknown>>(`
    select
      pic.pricecharting_id,
      pce.product_name,
      pce.expansion_name,
      pce.card_number,
      pce.loose_price_usd,
      pce.canonical_url,
      pce.image_url,
      pic.source_image_url,
      pic.public_url,
      pic.status,
      pic.byte_size,
      pic.attempts,
      pic.error_message,
      pic.last_attempt_at,
      pic.downloaded_at,
      pic.created_at as imported_at
    from pricecharting_image_cache pic
    join pricecharting_cache_entries pce using (pricecharting_id)
    order by pic.status, pce.product_name, pce.card_number
  `, [] as unknown[]);

  return result.rows.map((row: Record<string, unknown>) => {
    const status = String(row.status);
    const sourceImageUrl = String(row.source_image_url || "");
    const publicUrl = String(row.public_url || "");
    const cachedImageUrl = String(row.image_url || "");
    const downloadedAt = row.downloaded_at ? String(row.downloaded_at) : undefined;
    const lastAttemptAt = row.last_attempt_at ? String(row.last_attempt_at) : undefined;
    const byteSize = row.byte_size ? Number(row.byte_size) : 0;

    const sourceLabel = sourceImageUrl.startsWith("pokemontcg:") || sourceImageUrl.includes("pokemontcg.io")
      ? "PokemonTCG"
      : sourceImageUrl.startsWith("tcgdex:") || sourceImageUrl.includes("tcgdex.net")
        ? "TCGdex"
      : sourceImageUrl.includes("pricecharting") || sourceImageUrl.includes("storage.googleapis.com")
        ? "PriceCharting"
        : sourceImageUrl
          ? "Externa"
          : "Sin fuente";

    const statusColor = status === "downloaded" ? "#2f9e44" : status === "url_found" ? "#c1121f" : status === "failed" ? "#7f1d1d" : "#444";

    const lastAttemptRelative = lastAttemptAt
      ? new Date(lastAttemptAt).toLocaleString("es-AR")
      : "Nunca";

    return {
      priceChartingId: String(row.pricecharting_id),
      productName: String(row.product_name || ""),
      expansionName: String(row.expansion_name || ""),
      cardNumber: String(row.card_number || ""),
      loosePriceUsd: optionalNumber(row.loose_price_usd) ?? null,
      canonicalUrl: String(row.canonical_url || ""),
      imageUrl: publicUrl || cachedImageUrl || "",
      sourceImageUrl,
      publicUrl,
      status,
      sourceLabel,
      sourceImageFound: !!sourceImageUrl,
      downloadedLocally: status === "downloaded",
      bytesDownloaded: byteSize,
      imageBytes: byteSize || null,
      attempts: Number(row.attempts) || 0,
      errorMessage: String(row.error_message || ""),
      lastAttemptAt,
      downloadedAt,
      importedAt: String(row.imported_at),
      lastAttemptRelative,
      statusColor
    } as ImageCatalogEntry;
  });
}


export type OrderBoardWorkspace = {
  boards: Array<{ id: string; name: string }>;
  columns: Array<{ id: string; boardId: string; name: string; position: number }>;
  cards: Array<{ saleId: string; columnId: string; position: number }>;
};

const mainOrderBoardName = "Embalaje";
const completedOrderBoardName = "Completas";
const mainOrderBoardColumns = ["Pendientes de embalar", "Embaladas", "Pagadas", "A entregar", "Vencidas"];
const completedOrderBoardColumns = ["Entregadas", "Canceladas"];
const ruleColumnNames = new Set([...mainOrderBoardColumns, "A enviar", ...completedOrderBoardColumns].map((name) => name.toLowerCase()));

async function insertOrderBoard(db: PGlite, businessId: string, name: string, columns = mainOrderBoardColumns) {
  const id = crypto.randomUUID();
  await db.query("insert into order_boards (id,business_id,name) values ($1,$2,$3)", [id,businessId,name]);
  for (const [position, label] of columns.entries()) {
    await db.query("insert into order_board_columns (id,business_id,board_id,name,position) values ($1,$2,$3,$4,$5)", [crypto.randomUUID(),businessId,id,label,position]);
  }
  return id;
}

async function ensureOrderBoard(db: PGlite, businessId: string, name: string, columns: string[]) {
  let board = await db.query<{id:string}>("select id from order_boards where business_id=$1 and lower(name)=lower($2) order by created_at,id limit 1", [businessId,name]);
  const boardId = board.rows[0]?.id || await insertOrderBoard(db,businessId,name,columns);
  for (const label of columns) await ensureOrderBoardColumn(db,businessId,boardId,label);
  return boardId;
}

async function ensureOrderBoardColumn(db: PGlite, businessId: string, boardId: string, name: string) {
  const existing = await db.query<{id:string}>("select id from order_board_columns where business_id=$1 and board_id=$2 and lower(name)=lower($3) order by position,id limit 1", [businessId,boardId,name]);
  if (existing.rows[0]?.id) return existing.rows[0].id;
  if (name === "A entregar") {
    const legacy = await db.query<{id:string}>("select id from order_board_columns where business_id=$1 and board_id=$2 and lower(name)=lower('A enviar') order by position,id limit 1", [businessId,boardId]);
    if (legacy.rows[0]?.id) {
      await db.query("update order_board_columns set name=$1 where id=$2 and business_id=$3", [name,legacy.rows[0].id,businessId]);
      return legacy.rows[0].id;
    }
  }
  const id = crypto.randomUUID();
  await db.query("insert into order_board_columns(id,business_id,board_id,name,position) select $1,$2,$3,$4,coalesce(max(position),-1)+1 from order_board_columns where board_id=$3 and business_id=$2", [id,businessId,boardId,name]);
  return id;
}

async function ensureOrderBoardBasics(db: PGlite, businessId: string) {
  const mainBoardId = await ensureOrderBoard(db,businessId,mainOrderBoardName,mainOrderBoardColumns);
  const completedBoardId = await ensureOrderBoard(db,businessId,completedOrderBoardName,completedOrderBoardColumns);
  return {mainBoardId, completedBoardId};
}

async function getRuleTargetColumn(db: PGlite, businessId: string, saleId: string) {
  const {mainBoardId, completedBoardId} = await ensureOrderBoardBasics(db,businessId);
  const sale = await db.query<{status:string;total:number;packed:number;overdue:boolean|string;amountPaidArs:number;amountPaidUsd:number;totalArs:number;totalUsd:number}>(`
    select s.status,
      count(si.id)::integer as total,
      count(si.packed_at)::integer as packed,
      (s.payment_due_at is not null and s.payment_due_at < current_date) as overdue,
      coalesce(s.amount_paid_ars,0)::numeric as "amountPaidArs",
      coalesce(s.amount_paid_usd,0)::numeric as "amountPaidUsd",
      coalesce(s.total_ars,0)::numeric as "totalArs",
      coalesce(s.total_usd,0)::numeric as "totalUsd"
    from sales s
    left join sale_items si on si.sale_id=s.id and si.business_id=s.business_id
    where s.id=$1 and s.business_id=$2 and s.sale_type='reservation'
    group by s.id,s.status,s.payment_due_at,s.amount_paid_ars,s.amount_paid_usd,s.total_ars,s.total_usd
  `, [saleId,businessId]);
  const row = sale.rows[0];
  if (!row) return "";
  const allPacked = Number(row.total || 0) > 0 && Number(row.total || 0) === Number(row.packed || 0);
  const overdue = row.overdue === true || row.overdue === "true" || row.overdue === "t";
  const debtArs = Math.max(0, Number(row.totalArs || 0) - Number(row.amountPaidArs || 0));
  const debtUsd = Math.max(0, Number(row.totalUsd || 0) - Number(row.amountPaidUsd || 0));
  let boardId = mainBoardId;
  let columnName = "Pendientes de embalar";
  if (row.status === "delivered") {
    boardId = completedBoardId;
    columnName = "Entregadas";
  } else if (row.status === "cancelled") {
    boardId = completedBoardId;
    columnName = "Canceladas";
  } else if (row.status === "paid" && allPacked) {
    columnName = "A entregar";
  } else if (row.status === "paid") {
    columnName = "Pagadas";
  } else if (overdue && (debtArs > 0 || debtUsd > 0)) {
    columnName = "Vencidas";
  } else if (allPacked || row.status === "packed") {
    columnName = "Embaladas";
  }
  return ensureOrderBoardColumn(db,businessId,boardId,columnName);
}

export async function moveSaleToRuleColumn(db: PGlite, businessId: string, saleId: string, force = false) {
  const columnId = await getRuleTargetColumn(db,businessId,saleId);
  if (!columnId) return;
  const current = await db.query<{column_id:string;name:string}>("select c.column_id,bc.name from order_board_cards c join order_board_columns bc on bc.id=c.column_id and bc.business_id=c.business_id where c.sale_id=$1 and c.business_id=$2 limit 1", [saleId,businessId]);
  if (current.rows[0]?.column_id === columnId) return;
  if (current.rows[0] && !force && !ruleColumnNames.has(String(current.rows[0].name || "").toLowerCase())) return;
  const position = await db.query<{next:number}>("select coalesce(max(position)+1,0)::integer as next from order_board_cards where business_id=$1 and column_id=$2", [businessId,columnId]);
  await db.query(`
    insert into order_board_cards (sale_id,business_id,column_id,position)
    values($1,$2,$3,$4)
    on conflict(sale_id) do update set column_id=excluded.column_id,position=excluded.position
    where order_board_cards.business_id=excluded.business_id
  `, [saleId,businessId,columnId,Number(position.rows[0]?.next || 0)]);
}

async function syncOrderBoardRules(db: PGlite, businessId: string) {
  const {mainBoardId, completedBoardId} = await ensureOrderBoardBasics(db,businessId);
  const pendingColumnId = await ensureOrderBoardColumn(db,businessId,mainBoardId,"Pendientes de embalar");
  const packedColumnId = await ensureOrderBoardColumn(db,businessId,mainBoardId,"Embaladas");
  const paidColumnId = await ensureOrderBoardColumn(db,businessId,mainBoardId,"Pagadas");
  const readyColumnId = await ensureOrderBoardColumn(db,businessId,mainBoardId,"A entregar");
  const overdueColumnId = await ensureOrderBoardColumn(db,businessId,mainBoardId,"Vencidas");
  const deliveredColumnId = await ensureOrderBoardColumn(db,businessId,completedBoardId,"Entregadas");
  const cancelledColumnId = await ensureOrderBoardColumn(db,businessId,completedBoardId,"Canceladas");
  const standardNames = [...ruleColumnNames];
  const standardPlaceholders = standardNames.map((_, index) => `$${index + 9}`).join(",");
  await db.query(`
    with sale_state as (
      select s.id as sale_id,
        s.status,
        count(si.id)::integer as total,
        count(si.packed_at)::integer as packed,
        (s.payment_due_at is not null and s.payment_due_at < current_date) as overdue,
        greatest(0, coalesce(s.total_ars,0) - coalesce(s.amount_paid_ars,0)) as debt_ars,
        greatest(0, coalesce(s.total_usd,0) - coalesce(s.amount_paid_usd,0)) as debt_usd
      from sales s
      left join sale_items si on si.sale_id=s.id and si.business_id=s.business_id
      where s.business_id=$1 and s.sale_type='reservation'
      group by s.id,s.status,s.payment_due_at,s.total_ars,s.amount_paid_ars,s.amount_paid_usd,s.total_usd
    ),
    targets as (
      select sale_id,
        case
          when status='delivered' then $2::uuid
          when status='cancelled' then $3::uuid
          when status='paid' and total > 0 and total = packed then $4::uuid
          when status='paid' then $5::uuid
          when overdue and (debt_ars > 0 or debt_usd > 0) then $6::uuid
          when (total > 0 and total = packed) or status='packed' then $7::uuid
          else $8::uuid
        end as column_id
      from sale_state
    ),
    eligible as (
      select t.sale_id,t.column_id
      from targets t
      left join order_board_cards obc on obc.sale_id=t.sale_id and obc.business_id=$1
      left join order_board_columns occ on occ.id=obc.column_id and occ.business_id=obc.business_id
      where (obc.sale_id is null or obc.column_id <> t.column_id)
        and (obc.sale_id is null or lower(occ.name) in (${standardPlaceholders}))
    ),
    numbered as (
      select e.sale_id,e.column_id,
        coalesce((select max(position)+1 from order_board_cards where business_id=$1 and column_id=e.column_id),0)
          + row_number() over (partition by e.column_id order by e.sale_id) - 1 as position
      from eligible e
    )
    insert into order_board_cards (sale_id,business_id,column_id,position)
    select sale_id,$1,column_id,position from numbered
    on conflict(sale_id) do update set column_id=excluded.column_id,position=excluded.position
    where order_board_cards.business_id=excluded.business_id
  `, [businessId, deliveredColumnId, cancelledColumnId, readyColumnId, paidColumnId, overdueColumnId, packedColumnId, pendingColumnId, ...standardNames]);
}

async function syncSalePackedStatus(db: PGlite, businessId: string, saleId: string) {
  const packed = await db.query<{total:number;packed:number}>("select count(*)::integer as total,count(packed_at)::integer as packed from sale_items where business_id=$1 and sale_id=$2", [businessId,saleId]);
  const row = packed.rows[0];
  const allPacked = Number(row?.total || 0) > 0 && Number(row?.total || 0) === Number(row?.packed || 0);
  await db.query("update sales set status = case when $3 and status='pending' then 'packed' when not $3 and status='packed' then 'pending' else status end where id=$1 and business_id=$2 and status in ('pending','packed')", [saleId,businessId,allPacked]);
}

async function readOrderBoards(db: PGlite, businessId: string): Promise<OrderBoardWorkspace> {
  const boards = await db.query<{id:string;name:string}>(`
      select id,name from order_boards
      where business_id=$1
      order by case
        when lower(name)=lower($2) then 0
        when lower(name)=lower($3) then 1
        else 2
      end, created_at,id
    `, [businessId,mainOrderBoardName,completedOrderBoardName]);
  const columns = await db.query<{id:string;boardId:string;name:string;position:number}>('select id,board_id as "boardId",name,position from order_board_columns where business_id=$1 order by position,id',[businessId]);
  const cards = await db.query<{saleId:string;columnId:string;position:number}>('select sale_id as "saleId",column_id as "columnId",position from order_board_cards where business_id=$1 order by position,sale_id',[businessId]);
  return {boards:boards.rows,columns:columns.rows,cards:cards.rows};
}

export async function getOrderBoards(db: PGlite, businessId: string): Promise<OrderBoardWorkspace> {
  return inventoryTransaction(db, async tx => {
    if (getOperationalDatabaseDriver(tx) === "pglite") {
      await syncOrderBoardRules(tx,businessId);
    } else {
      await ensureOrderBoardBasics(tx,businessId);
      const missing = await tx.query<{missing:string}>(
        "select s.id as missing from sales s left join order_board_cards c on c.sale_id=s.id and c.business_id=s.business_id where s.business_id=$1 and s.sale_type='reservation' and c.sale_id is null limit 1",
        [businessId]
      );
      if (missing.rows[0]) await syncOrderBoardRules(tx,businessId);
    }
    return readOrderBoards(tx,businessId);
  });
}

export async function changeOrderBoard(db: PGlite, input: {action:string; name?:string; boardId?:string; columnId?:string; saleId?:string; beforeSaleId?:string}, actor: AuthenticatedUser) {
  await inventoryTransaction(db, async tx => {
    const name = String(input.name || "").trim();
    if (["createBoard","createColumn","renameBoard","renameColumn"].includes(input.action) && (!name || name.length > 80)) throw new Error("El nombre debe tener entre 1 y 80 caracteres.");
    const businessId = actor.businessId;
    if (input.action === "createBoard") {
      await insertOrderBoard(tx,businessId,name);
    } else if (input.action === "createColumn" || input.action === "renameBoard") {
      const board = await tx.query("select id from order_boards where id=$1 and business_id=$2",[input.boardId,businessId]);
      if (!board.rows.length) throw new Error("El tablero ya no existe.");
      if (input.action === "renameBoard") await tx.query("update order_boards set name=$1 where id=$2 and business_id=$3",[name,input.boardId,businessId]);
      else await tx.query("insert into order_board_columns(id,business_id,board_id,name,position) select $1,$2,$3,$4,coalesce(max(position),-1)+1 from order_board_columns where board_id=$3 and business_id=$2",[crypto.randomUUID(),businessId,input.boardId,name]);
    } else if (input.action === "renameColumn" || input.action === "move") {
      const column = await tx.query("select id from order_board_columns where id=$1 and business_id=$2",[input.columnId,businessId]);
      if (!column.rows.length) throw new Error("La columna ya no existe.");
      if (input.action === "renameColumn") await tx.query("update order_board_columns set name=$1 where id=$2 and business_id=$3",[name,input.columnId,businessId]);
      else {
        const sale = await tx.query("select id from sales where id=$1 and business_id=$2 and sale_type='reservation'",[input.saleId,businessId]);
        if (!sale.rows.length) throw new Error("La orden ya no esta disponible.");
        const rows = await tx.query<{sale_id:string}>("select sale_id from order_board_cards where column_id=$1 and business_id=$2 and sale_id<>$3 order by position,sale_id",[input.columnId,businessId,input.saleId]);
        const ids = rows.rows.map(row=>row.sale_id);
        const before = input.beforeSaleId ? ids.indexOf(input.beforeSaleId) : -1;
        ids.splice(before < 0 ? ids.length : before,0,input.saleId!);
        await tx.query("insert into order_board_cards (sale_id,business_id,column_id,position) values($1,$2,$3,0) on conflict(sale_id) do update set column_id=excluded.column_id,position=0 where order_board_cards.business_id=excluded.business_id",[input.saleId,businessId,input.columnId]);
        for (const [position,id] of ids.entries()) await tx.query("update order_board_cards set position=$1 where sale_id=$2 and business_id=$3",[position,id,businessId]);
      }
    } else throw new Error("Accion de tablero desconocida.");
    await writeAudit(tx,actor,"order.board."+input.action,"order_board",input.boardId || input.columnId || actor.businessId,null,input);
  });
  return input.action === "move" ? readOrderBoards(db,actor.businessId) : getOrderBoards(db,actor.businessId);
}



export type PriceHistorySource = "pricecharting" | "tcgplayer" | "coolstuff" | "tcgapi";
export const priceHistorySources: readonly PriceHistorySource[] = ["pricecharting", "tcgplayer", "coolstuff", "tcgapi"];

export type PriceHistoryPoint = {
  snapshotDate: string;
  priceChartingId: string;
  finish: string;
  condition: string;
  source: PriceHistorySource;
  priceUsd: number;
};

export type PriceChangeRow = {
  inventoryItemId: string;
  sku: string;
  name: string;
  expansion: string;
  number: string;
  imageUrl: string;
  finish: string;
  condition: string;
  quantityOnHand: number;
  priceArs: number;
  priceChartingId: string;
  source: "pricecharting" | "tcgplayer";
  currentUsd: number;
  usd7d: number | null;
  usd30d: number | null;
  usd90d: number | null;
  change7dPct: number | null;
  change30dPct: number | null;
  change90dPct: number | null;
  min90dUsd: number;
  max90dUsd: number;
  fromMax90dPct: number;
  costUsd: number | null;
  marketBelowCost: boolean;
  saleBelowCost: boolean;
  historySince: string;
};

export type PriceChangesReport = {
  today: string;
  tracked: number;
  withHistory30d: number;
  marketBelowCost: number;
  saleBelowCost: number;
  droppedFromMax: number;
  items: PriceChangeRow[];
};

const priceHistoryTimeZone = "America/Argentina/Buenos_Aires";

export function priceHistoryToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: priceHistoryTimeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function shiftPriceHistoryDate(date: string, days: number): string {
  const value = new Date(date + "T00:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function isPriceHistoryDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + "T00:00:00Z")) && shiftPriceHistoryDate(value, 0) === value;
}

function normalizePriceHistoryPoint(point: PriceHistoryPoint): PriceHistoryPoint {
  return {
    snapshotDate: String(point.snapshotDate || "").trim(),
    priceChartingId: String(point.priceChartingId || "").trim(),
    finish: String(point.finish || "").trim().toLowerCase(),
    condition: String(point.condition || "").trim().toUpperCase(),
    source: point.source,
    priceUsd: Math.round(Number(point.priceUsd) * 100) / 100
  };
}

function priceHistoryKey(point: Pick<PriceHistoryPoint, "priceChartingId" | "finish" | "condition" | "source">): string {
  return [point.priceChartingId, point.finish, point.condition, point.source].join("|");
}

function mapPriceHistoryRow(row: Record<string, unknown>): PriceHistoryPoint {
  return {
    snapshotDate: String(row.snapshot_date).slice(0, 10),
    priceChartingId: String(row.pricecharting_id),
    finish: String(row.finish),
    condition: String(row.condition),
    source: String(row.source) as PriceHistorySource,
    priceUsd: Number(row.price_usd)
  };
}

async function writePriceHistoryPoints(db: PGlite, points: PriceHistoryPoint[], onlyChanged: boolean): Promise<number> {
  let pending = points;
  if (onlyChanged && pending.length) {
    // Only store a new point when the price moved since the latest stored point.
    const onOrBefore = pending.reduce((latestDate, point) => (point.snapshotDate > latestDate ? point.snapshotDate : latestDate), "");
    const result = await db.query<Record<string, unknown>>(
      "select distinct on (pricecharting_id, finish, condition, source) snapshot_date::text as snapshot_date, pricecharting_id, finish, condition, source, price_usd " +
      "from price_history where pricecharting_id = any($1::text[]) and snapshot_date <= $2::date " +
      "order by pricecharting_id, finish, condition, source, snapshot_date desc",
      [[...new Set(pending.map((point) => point.priceChartingId))], onOrBefore]
    );
    const latest = new Map(result.rows.map((row) => {
      const point = mapPriceHistoryRow(row);
      return [priceHistoryKey(point), point.priceUsd] as const;
    }));
    pending = pending.filter((point) => latest.get(priceHistoryKey(point)) !== point.priceUsd);
  }
  for (let start = 0; start < pending.length; start += 400) {
    const chunk = pending.slice(start, start + 400);
    const params: unknown[] = [];
    const values = chunk.map((point, index) => {
      params.push(point.snapshotDate, point.priceChartingId, point.finish, point.condition, point.source, point.priceUsd);
      const offset = index * 6;
      return "($" + (offset + 1) + "::date, $" + (offset + 2) + ", $" + (offset + 3) + ", $" + (offset + 4) + ", $" + (offset + 5) + ", $" + (offset + 6) + ")";
    });
    await db.query(
      "insert into price_history (snapshot_date, pricecharting_id, finish, condition, source, price_usd) values " + values.join(", ") +
      " on conflict (pricecharting_id, finish, condition, source, snapshot_date) do update set price_usd = excluded.price_usd, recorded_at = now()",
      params
    );
  }
  return pending.length;
}

export async function recordPriceHistorySnapshot(db: PGlite, input: { snapshotDate?: string } = {}): Promise<{ snapshotDate: string; cards: number; points: number; written: number }> {
  const snapshotDate = input.snapshotDate || priceHistoryToday();
  if (!isPriceHistoryDate(snapshotDate)) throw new Error("Fecha de historial invalida.");
  const businesses = await db.query<Record<string, unknown>>("select distinct business_id from inventory_items where quantity_on_hand > 0");
  const points = new Map<string, PriceHistoryPoint>();
  for (const business of businesses.rows) {
    const stock = await listStockInternal(db, String(business.business_id));
    for (const item of stock.items) {
      const references = item.priceReferences;
      const priceChartingId = references.priceCharting.priceChartingId;
      if (item.quantityOnHand <= 0 || !priceChartingId) continue;
      const prices: Array<[PriceHistorySource, number | null]> = [
        ["pricecharting", references.priceCharting.usd],
        ["tcgplayer", references.tcgplayer.marketPriceUsd ?? references.tcgplayer.usd],
        ["coolstuff", references.coolstuff.usd]
      ];
      for (const [source, usd] of prices) {
        if (!(usd && usd > 0)) continue;
        const point = normalizePriceHistoryPoint({ snapshotDate, priceChartingId, finish: item.variant.finish, condition: item.variant.condition, source, priceUsd: usd });
        points.set(priceHistoryKey(point), point);
      }
    }
  }
  const written = await writePriceHistoryPoints(db, [...points.values()], true);
  return { snapshotDate, cards: new Set([...points.values()].map((point) => point.priceChartingId)).size, points: points.size, written };
}

export async function importPriceHistory(db: PGlite, points: PriceHistoryPoint[], actor: AuthenticatedUser): Promise<{ received: number; written: number }> {
  if (actor.roles && !actor.roles.includes("admin")) throw new Error("Se requiere rol administrador.");
  if (!Array.isArray(points) || !points.length) throw new Error("No hay puntos de historial para importar.");
  if (points.length > 5000) throw new Error("Maximo 5000 puntos por tanda.");
  const latestAllowed = shiftPriceHistoryDate(priceHistoryToday(), 1);
  const unique = new Map<string, PriceHistoryPoint>();
  points.forEach((raw, index) => {
    const point = normalizePriceHistoryPoint(raw);
    if (!isPriceHistoryDate(point.snapshotDate) || point.snapshotDate > latestAllowed) throw new Error("Fila " + (index + 1) + ": fecha invalida.");
    if (!point.priceChartingId || point.priceChartingId.length > 80) throw new Error("Fila " + (index + 1) + ": falta el ID de PriceCharting.");
    if (!priceHistorySources.includes(point.source)) throw new Error("Fila " + (index + 1) + ": fuente invalida.");
    if (!Number.isFinite(point.priceUsd) || point.priceUsd <= 0 || point.priceUsd > 1000000) throw new Error("Fila " + (index + 1) + ": precio invalido.");
    unique.set(priceHistoryKey(point) + "|" + point.snapshotDate, point);
  });
  return { received: points.length, written: await writePriceHistoryPoints(db, [...unique.values()], false) };
}

export async function getPriceHistory(db: PGlite, input: { priceChartingId: string; finish?: string; condition?: string; days?: number }): Promise<{ points: PriceHistoryPoint[] }> {
  const priceChartingId = String(input.priceChartingId || "").trim();
  if (!priceChartingId) throw new Error("Falta el ID de PriceCharting.");
  const days = Math.max(1, Math.min(1000, Math.floor(Number(input.days) || 365)));
  const result = await db.query<Record<string, unknown>>(
    "select snapshot_date::text as snapshot_date, pricecharting_id, finish, condition, source, price_usd from price_history " +
    "where pricecharting_id = $1 and ($2 = '' or finish = $2) and ($3 = '' or condition = $3) and snapshot_date >= $4::date " +
    "order by snapshot_date, source",
    [priceChartingId, String(input.finish || "").trim().toLowerCase(), String(input.condition || "").trim().toUpperCase(), shiftPriceHistoryDate(priceHistoryToday(), -days)]
  );
  return { points: result.rows.map(mapPriceHistoryRow) };
}

export async function listPriceChanges(db: PGlite, businessId: string, input: { blueRateSell: number; today?: string }): Promise<PriceChangesReport> {
  const today = input.today || priceHistoryToday();
  const blueRateSell = Math.max(1, Number(input.blueRateSell) || 0);
  const stock = await listStockInternal(db, businessId);
  const items = stock.items.filter((item) => item.quantityOnHand > 0 && item.priceReferences.priceCharting.priceChartingId);
  const ids = [...new Set(items.map((item) => item.priceReferences.priceCharting.priceChartingId))];
  const windowStart = shiftPriceHistoryDate(today, -120);
  const series = new Map<string, Array<{ date: string; usd: number; rank: number }>>();
  if (ids.length) {
    const inWindow = await db.query<Record<string, unknown>>(
      "select snapshot_date::text as snapshot_date, pricecharting_id, finish, condition, source, price_usd from price_history " +
      "where pricecharting_id = any($1::text[]) and source <> 'coolstuff' and snapshot_date > $2::date and snapshot_date <= $3::date",
      [ids, windowStart, today]
    );
    const carried = await db.query<Record<string, unknown>>(
      "select distinct on (pricecharting_id, finish, condition, source) snapshot_date::text as snapshot_date, pricecharting_id, finish, condition, source, price_usd " +
      "from price_history where pricecharting_id = any($1::text[]) and source <> 'coolstuff' and snapshot_date <= $2::date " +
      "order by pricecharting_id, finish, condition, source, snapshot_date desc",
      [ids, windowStart]
    );
    for (const row of [...carried.rows, ...inWindow.rows]) {
      const point = mapPriceHistoryRow(row);
      // Backfilled TCG API prices extend the TCGplayer series; the daily TCGplayer price wins on the same date.
      const source = point.source === "tcgapi" ? "tcgplayer" : point.source;
      const key = priceHistoryKey({ ...point, source });
      const list = series.get(key) || [];
      list.push({ date: point.snapshotDate, usd: point.priceUsd, rank: point.source === "tcgapi" ? 1 : 0 });
      series.set(key, list);
    }
    for (const [key, list] of series) {
      const byDate = new Map<string, { date: string; usd: number; rank: number }>();
      for (const point of list) {
        const previous = byDate.get(point.date);
        if (!previous || point.rank < previous.rank) byDate.set(point.date, point);
      }
      series.set(key, [...byDate.values()].sort((left, right) => left.date.localeCompare(right.date)));
    }
  }
  const round1 = (value: number) => Math.round(value * 10) / 10;
  const rows: PriceChangeRow[] = [];
  for (const item of items) {
    const priceChartingId = item.priceReferences.priceCharting.priceChartingId;
    const finish = item.variant.finish.trim().toLowerCase();
    const condition = item.variant.condition.trim().toUpperCase();
    let source: "pricecharting" | "tcgplayer" = "pricecharting";
    let points = series.get(priceHistoryKey({ priceChartingId, finish, condition, source })) || [];
    if (!points.length) {
      source = "tcgplayer";
      points = series.get(priceHistoryKey({ priceChartingId, finish, condition, source })) || [];
    }
    if (!points.length) continue;
    const priceAt = (date: string) => {
      let value: number | null = null;
      for (const point of points) {
        if (point.date > date) break;
        value = point.usd;
      }
      return value;
    };
    const currentUsd = priceAt(today);
    if (!currentUsd) continue;
    const since90 = shiftPriceHistoryDate(today, -90);
    const window = [priceAt(since90), ...points.filter((point) => point.date > since90).map((point) => point.usd)].filter((value): value is number => value !== null);
    const change = (past: number | null) => (past ? round1(((currentUsd - past) / past) * 100) : null);
    const usd7d = priceAt(shiftPriceHistoryDate(today, -7));
    const usd30d = priceAt(shiftPriceHistoryDate(today, -30));
    const usd90d = priceAt(since90);
    const max90dUsd = Math.max(...window);
    const costUsd = item.purchaseCost && item.purchaseCost > 0 ? (item.purchaseCurrency === "USD" ? item.purchaseCost : item.purchaseCost / blueRateSell) : null;
    rows.push({
      inventoryItemId: item.id,
      sku: item.sku,
      name: item.product.name,
      expansion: item.product.expansion,
      number: item.product.number || "",
      imageUrl: item.product.imageUrl || "",
      finish,
      condition,
      quantityOnHand: item.quantityOnHand,
      priceArs: item.priceArs,
      priceChartingId,
      source,
      currentUsd,
      usd7d,
      usd30d,
      usd90d,
      change7dPct: change(usd7d),
      change30dPct: change(usd30d),
      change90dPct: change(usd90d),
      min90dUsd: Math.min(...window),
      max90dUsd,
      fromMax90dPct: round1(((currentUsd - max90dUsd) / max90dUsd) * 100),
      costUsd: costUsd === null ? null : Math.round(costUsd * 100) / 100,
      marketBelowCost: costUsd !== null && currentUsd < costUsd,
      saleBelowCost: costUsd !== null && item.priceArs > 0 && item.priceArs / blueRateSell < costUsd,
      historySince: points[0].date
    });
  }
  const weight = (row: PriceChangeRow) => Math.abs(row.change30dPct ?? row.change7dPct ?? 0) * row.currentUsd * row.quantityOnHand;
  rows.sort((left, right) => weight(right) - weight(left) || right.currentUsd - left.currentUsd);
  return {
    today,
    tracked: rows.length,
    withHistory30d: rows.filter((row) => row.usd30d !== null).length,
    marketBelowCost: rows.filter((row) => row.marketBelowCost).length,
    saleBelowCost: rows.filter((row) => row.saleBelowCost).length,
    droppedFromMax: rows.filter((row) => row.fromMax90dPct <= -20).length,
    items: rows
  };
}


export { listTournaments, getTournament, createTournament, commandTournament } from './tournaments.js';
export type { TournamentDocument } from './tournaments.js';

export { registerTournamentAccount, loginTournamentAccount, getTournamentAccount, logoutTournamentAccount } from './tournament-auth.js';
export type { TournamentAccount } from './tournament-auth.js';
export { listSpaceTournaments, getSpaceTournament, createSpaceTournament, commandSpaceTournament } from './tournament-space.js';
