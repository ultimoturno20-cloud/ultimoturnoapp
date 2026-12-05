export type ClosedClaimLeftover = {
  id: string; productName: string; expansionName: string; cardNumber: string;
  imageUrl: string; quantity: number; finalPriceArs: number; finalPriceUsd: number;
};
export type ClosedClaimLabelLine = {
  name: string; quantity: number; unitPriceArs: number; unitPriceUsd: number;
  totalArs: number; totalUsd: number; free: boolean;
  identityKey?: string;
};
export type ClosedClaimBuyer = {
  buyer: string; units: number; totalArs: number; totalUsd: number; lines: ClosedClaimLabelLine[];
};
export type ClosedClaimExport = {
  claim: { id: string; name: string; closedAt: string };
  leftovers: ClosedClaimLeftover[];
  buyers: ClosedClaimBuyer[];
};

export function formatClaimLabelCard(name: string, expansionName = "", cardNumber = ""): string {
  const number = String(cardNumber || "").trim().replace(/^#+\s*/, "");
  return [String(name || "").trim(), String(expansionName || "").trim(), number ? "#" + number : ""].filter(Boolean).join(" - ");
}

export type PackageLabelsDocument = { title: string; buyers: ClosedClaimBuyer[]; consolidateCards?: boolean };
