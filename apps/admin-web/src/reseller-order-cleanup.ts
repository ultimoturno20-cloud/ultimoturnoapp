export type ResellerCleanupOrder = {
  id: string; customerName: string; saleType: string; status: string;
  assignedResellerUserId?: string; totalArs: number; totalUsd?: number;
  amountPaidArs?: number; amountPaidUsd?: number;
};

export function pendingResellerOrders<T extends ResellerCleanupOrder>(orders: T[]): T[] {
  const seen = new Set<string>();
  return orders.filter(order => {
    if (!order.id || seen.has(order.id) || order.saleType !== "reservation"
      || !["pending", "packed"].includes(order.status) || !order.assignedResellerUserId?.trim()) return false;
    seen.add(order.id); return true;
  });
}

/** Deliberately sequential: stop on unknown outcome, never replay a POST. Each
 * existing cancellation endpoint rechecks pending/packed status in its tx. */
export async function cancelResellerOrders(
  orders: ResellerCleanupOrder[],
  cancel: (id: string) => Promise<void>,
  progress: (done: number, total: number) => void
) {
  const targets = pendingResellerOrders(orders);
  let done = 0;
  for (const order of targets) {
    await cancel(order.id);
    done += 1; progress(done, targets.length);
  }
  return done;
}
