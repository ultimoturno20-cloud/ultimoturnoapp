import { formatClaimLabelCard, type ClosedClaimExport, type PackageLabelsDocument } from "@ultimoturno/domain";

type ClaimLabelsOrderPreview = {
  claimId: string; claimName: string;
  buyers: Array<{ buyer: string; units: number; totalArs: number; totalUsd: number;
    lines: Array<{ kind: "card" | "free"; productName: string; displayName: string; expansionName?: string; cardNumber?: string; quantity: number;
      unitPriceArs: number; unitPriceUsd: number; lineTotalArs: number; lineTotalUsd: number }> }>;
};
export function claimLabelsFromPreview(preview: ClaimLabelsOrderPreview, expectedClaimId: string): ClosedClaimExport {
  if (preview.claimId !== expectedClaimId) throw new Error("El claim activo cambio. Actualiza antes de generar las etiquetas.");
  return { claim: { id: preview.claimId, name: preview.claimName, closedAt: "" }, leftovers: [],
    buyers: preview.buyers.map(buyer => ({ buyer: buyer.buyer, units: buyer.units,
      totalArs: Math.round(buyer.totalArs * 100) / 100, totalUsd: Math.round(buyer.totalUsd * 100) / 100,
      lines: buyer.lines.map(line => ({ name: formatClaimLabelCard(line.kind === "free" ? line.displayName.replace(/^FREE - /, "") : line.productName,
        line.expansionName, line.kind === "card" ? line.cardNumber : ""),
        quantity: line.quantity, unitPriceArs: line.unitPriceArs, unitPriceUsd: line.unitPriceUsd,
        totalArs: line.lineTotalArs, totalUsd: line.lineTotalUsd, free: line.kind === "free" }))
    })) };
}

const labelWidth = 60;
const labelPadding = 3;
const maxLabelHeight = 270;
const lineHeight = 4.3;
export type LabelBlock = { buyer: string; part: number; parts: number; header: string[]; lines: string[]; height: number };
const money = (value: number, currency: string) => currency + " " + value.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function claimLabelPrice(ars: number, usd: number) {
  return [ars > 0 ? money(ars, "ARS $") : "", usd > 0 ? money(usd, "USD $") : ""].filter(Boolean).join(" + ") || "Sin precio";
}
export function wrapLabelText(text: string, measure: (text: string) => number, width = labelWidth - labelPadding * 2): string[] {
  const lines: string[] = [];
  let line = "";
  // Split oversized words too, so names/numbers cannot escape the physical label.
  for (const char of Array.from(String(text).replace(/\s+/g, " ").trim())) {
    if (measure(line + char) > width && line) {
      const space = line.lastIndexOf(" ");
      if (space > 0) { lines.push(line.slice(0, space)); line = line.slice(space + 1); }
      else { lines.push(line); line = ""; }
    }
    line += char;
  }
  if (line.trim()) lines.push(line.trim());
  return lines.length ? lines : [""];
}
export function buildClaimLabelBlocks(data: Pick<PackageLabelsDocument, "buyers" | "consolidateCards">, measure: (text: string) => number): LabelBlock[] {
  const blocks: LabelBlock[] = [];
  for (const buyer of data.buyers) {
    const buyerLines = wrapLabelText(buyer.buyer, measure);
    // A pathological name must still fit on paper; put its overflow in the detail.
    const heading = buyerLines.slice(0, 5);
    const groups: string[][] = [];
    if (buyerLines.length > 5) groups.push(buyerLines.slice(5));
    const cardRows = new Map<string, { name: string; quantity: number }>();
    for (const [index, line] of buyer.lines.entries()) {
      const key = data.consolidateCards && line.identityKey ? JSON.stringify([line.identityKey, line.name]) : "line:" + index;
      const row = cardRows.get(key);
      if (row) row.quantity += line.quantity;
      else cardRows.set(key, { name: line.name, quantity: line.quantity });
    }
    for (const row of cardRows.values()) {
      const suffix = data.consolidateCards && row.quantity > 1 ? " x" + row.quantity : "";
      groups.push(wrapLabelText(row.name + suffix, measure));
    }
    groups.push(wrapLabelText("Total: " + (buyer.totalArs || buyer.totalUsd ? claimLabelPrice(buyer.totalArs, buyer.totalUsd) : "Sin cargo"), measure));
    const headerRows = heading;
    const headerHeight = labelPadding * 2 + headerRows.length * lineHeight + 2 + lineHeight;
    const capacity = Math.max(1, Math.floor((maxLabelHeight - headerHeight - labelPadding * 2) / lineHeight));
    const chunks: string[][] = [];
    let current: string[] = [];
    for (const group of groups) {
      if (current.length && current.length + group.length > capacity) { chunks.push(current); current = []; }
      for (const line of group) {
        if (current.length === capacity) { chunks.push(current); current = []; }
        current.push(line);
      }
    }
    if (current.length) chunks.push(current);
    for (const [part, lines] of chunks.entries()) {
      blocks.push({ buyer: buyer.buyer, part: part + 1, parts: chunks.length, header: headerRows, lines,
        height: headerHeight - (chunks.length === 1 ? lineHeight : 0) + lines.length * lineHeight });
    }
  }
  return blocks;
}
export function placeClaimLabels(blocks: LabelBlock[]) {
  let page = 0, column = 0, y = 10;
  return blocks.map(block => {
    if (y + block.height > 287) { y = 10; column++; }
    if (column === 3) { column = 0; page++; }
    const placement = { block, page, x: 10 + column * 65, y };
    y += block.height + 4;
    return placement;
  });
}
export async function createClaimLabelsPdf(data: ClosedClaimExport): Promise<Uint8Array> {
  if (!data.buyers.length) throw new Error("Este claim no tiene compradores para generar etiquetas.");
  return createPackageLabelsPdf({ title: "Etiquetas - " + data.claim.name, buyers: data.buyers });
}
export async function createPackageLabelsPdf(data: PackageLabelsDocument): Promise<Uint8Array> {
  if (!data.buyers.length) throw new Error("No hay etiquetas para generar.");
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  const pxPerMm = 300 / 25.4;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudieron preparar las etiquetas.");
  // Layout and rendering use the same font metrics; rasterize at 300 dpi for Unicode names.
  context.font = "bold " + (3 * pxPerMm) + "px Arial, sans-serif";
  const measure = (text: string) => context.measureText(text).width / pxPerMm;
  const blocks = buildClaimLabelBlocks(data, measure);
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(data.title);
  const mm = 72 / 25.4;
  for (const { block, page: index, x, y } of placeClaimLabels(blocks)) {
    while (pdf.getPageCount() <= index) pdf.addPage([210 * mm, 297 * mm]);
    canvas.width = Math.ceil(labelWidth * pxPerMm);
    canvas.height = Math.ceil(block.height * pxPerMm);
    context.setTransform(pxPerMm, 0, 0, pxPerMm, 0, 0);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, labelWidth, block.height);
    context.strokeStyle = "#777777";
    context.lineWidth = 0.15;
    context.setLineDash([1, 1]);
    context.strokeRect(0.2, 0.2, labelWidth - 0.4, block.height - 0.4);
    context.setLineDash([]);
    context.fillStyle = "#111111";
    context.textBaseline = "top";
    context.font = "3px Arial, sans-serif";
    let cursor = labelPadding;
    for (const text of block.header) {
      context.font = "bold 3px Arial, sans-serif";
      context.fillText(text, labelPadding, cursor);
      cursor += lineHeight;
    }
    context.font = "3px Arial, sans-serif";
    if (block.parts > 1) { context.fillText("Continuación " + block.part + "/" + block.parts, labelPadding, cursor); cursor += lineHeight; }
    cursor += 2;
    context.beginPath(); context.moveTo(3, cursor - 1); context.lineTo(57, cursor - 1); context.stroke();
    for (const text of block.lines) { context.fillText(text, labelPadding, cursor); cursor += lineHeight; }
    const image = await pdf.embedPng(canvas.toDataURL("image/png"));
    pdf.getPage(index).drawImage(image, { x: x * mm, y: (297 - y - block.height) * mm, width: labelWidth * mm, height: block.height * mm });
  }
  return pdf.save();
}
