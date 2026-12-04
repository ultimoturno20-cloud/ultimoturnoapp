export type ClosedClaimLeftover = {
  id: string; productName: string; expansionName: string; cardNumber: string;
  imageUrl: string; quantity: number; finalPriceArs: number; finalPriceUsd: number;
};
export type ClosedClaimLabelLine = {
  name: string; quantity: number; unitPriceArs: number; unitPriceUsd: number;
  totalArs: number; totalUsd: number; free: boolean;
};
export type ClosedClaimBuyer = {
  buyer: string; units: number; totalArs: number; totalUsd: number; lines: ClosedClaimLabelLine[];
};
export type ClosedClaimExport = {
  claim: { id: string; name: string; closedAt: string };
  leftovers: ClosedClaimLeftover[];
  buyers: ClosedClaimBuyer[];
};
