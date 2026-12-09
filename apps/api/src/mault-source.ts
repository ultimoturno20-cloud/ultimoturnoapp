import { maultCopyFingerprint, maultImageTextKey, maultNumberKey, type MaultIntakeCopy, type MaultResolvedImage } from "@ultimoturno/domain";

type Fetcher = typeof fetch;
const error = (message: string): never => { throw new Error(message); };
class ProviderHttpError extends Error { constructor(public status: number) { super(`Proveedor HTTP ${status}.`); } }
async function bytes(response: Response, limit: number) {
  if (!response.body || Number(response.headers.get("content-length") || 0) > limit) error("Respuesta del proveedor demasiado grande.");
  const reader = response.body!.getReader(), chunks: Uint8Array[] = [];
  let total = 0;
  try { for (;;) { const chunk = await reader.read(); if (chunk.done) break;
    total += chunk.value.length; if (total > limit) error("Respuesta del proveedor demasiado grande."); chunks.push(chunk.value); }
  } finally { await reader.cancel().catch(() => undefined); }
  return Buffer.concat(chunks);
}
async function json(url: URL, fetcher: Fetcher, headers: Record<string, string> = {}) {
  let response: Response;
  try { response = await fetcher(url.href, { method: "GET", headers: { Accept: "application/json", ...headers }, redirect: "error", signal: AbortSignal.timeout(8000) }); }
  catch { return error("No se pudo conectar al proveedor."); }
  if (!response.ok) throw new ProviderHttpError(response.status);
  if (!response.headers.get("content-type")?.includes("application/json")) error("El proveedor no devolvio JSON.");
  const body = await bytes(response, 2_000_000);
  try { return JSON.parse(body.toString("utf8")); } catch { return error("JSON de proveedor invalido."); }
}
export function maultSource(options: { baseUrl: string; apiKey: string }, fetcher: Fetcher = fetch) {
  const base = new URL(options.baseUrl);
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash
    || !options.apiKey.startsWith("mv_") || /\s/.test(options.apiKey)) error("Configuracion privada Mault invalida.");
  const root = base.href.replace(/\/$/, "") + "/v1/";
  const target = (value: string, endpoint: string) => {
    const u = new URL(value, root), path = new URL(root + endpoint).pathname;
    const alias = path.startsWith("/api/v1/") ? path.slice(4) : path;
    if (u.origin !== base.origin || u.username || u.password || u.hash || ![path, alias].includes(u.pathname)) error("Paginacion Mault fuera de alcance.");
    u.pathname = path; return u;
  };
  const list = async (url: URL) => {
    const body = await json(url, fetcher, { "X-API-Key": options.apiKey });
    if (!body || body.object !== "list" || !Array.isArray(body.data) || typeof body.has_more !== "boolean") error("Lista Mault invalida.");
    return body;
  };
  return {
    async card(id: string): Promise<unknown> {
      if (!id || id.length > 200) error("Identificador de copia invalido.");
      const body = await json(new URL(root + "cards/" + encodeURIComponent(id)), fetcher, { "X-API-Key": options.apiKey });
      if (!body || body.object !== "scanned_card" || body.id !== id) error("La copia fuente no coincide.");
      return body;
    },
    async collections(): Promise<Array<{ id: string; name: string }>> {
      const body = await list(new URL(root + "collections"));
      if (body.has_more || body.data.some((c: { id?: unknown; name?: unknown }) => !c || typeof c.id !== "string" || typeof c.name !== "string")) error("Colecciones Mault invalidas.");
      return body.data;
    },
    async page(nextPage: string | null, since: string | null) {
      const first = new URL(root + "cards"); first.searchParams.set("limit", "200"); if (since) first.searchParams.set("since", since);
      const url = nextPage ? target(nextPage, "cards") : first;
      if (url.searchParams.get("limit") !== "200" || (url.searchParams.get("since") || null) !== since) error("Paginacion Mault cambio sus filtros.");
      const body = await list(url);
      if (body.data.length > 200 || !Number.isFinite(Date.parse(body.next_since))) error("Pagina Mault invalida.");
      let following: string | null = null;
      if (body.has_more) {
        if (typeof body.next_page !== "string") error("Falta la pagina siguiente de Mault.");
        const next = target(body.next_page, "cards");
        if (next.href === url.href || next.searchParams.get("limit") !== "200" || (next.searchParams.get("since") || null) !== since) error("Paginacion Mault invalida.");
        following = next.href;
      }
      return { cards: body.data as unknown[], nextPage: following, nextSince: new Date(body.next_since).toISOString() };
    },
  };
}

export async function verifyMaultImage(imageUrl: string, sourceLanguage: string, fetcher: Fetcher = fetch) {
  let url: URL;
  try { url = new URL(imageUrl); } catch { return error("URL de imagen invalida."); }
  if (url.protocol !== "https:" || url.hostname !== "assets.tcgdex.net" || url.port || url.username || url.password
    || url.search || url.hash || url.pathname.split("/")[1] !== sourceLanguage.toLowerCase()) error("Imagen fuera del proveedor o idioma permitido.");
  let response: Response;
  try { response = await fetcher(url.href, { redirect: "error", signal: AbortSignal.timeout(8000) }); }
  catch { return error("No se pudo verificar la imagen."); }
  if (!response.ok) error(`Imagen HTTP ${response.status}.`);
  const mime = (response.headers.get("content-type") || "").split(";")[0].toLowerCase();
  const body = await bytes(response, 8_000_000);
  const valid = (mime === "image/webp" && body.toString("ascii", 0, 4) === "RIFF" && body.toString("ascii", 8, 12) === "WEBP")
    || (mime === "image/png" && body.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
    || (mime === "image/jpeg" && body[0] === 255 && body[1] === 216 && body[2] === 255);
  if (!valid || body.length < 20) error("El archivo no es una imagen valida.");
  return url.href;
}
type ImageCard = { id: string; name: string; localId: string; image: string; set: { id: string; name: string; cardCount?: { official?: number } } };
function matchesImageCard(copy: MaultIntakeCopy, card: ImageCard) {
  const parts = copy.number.split("/");
  return parts.length <= 2 && typeof card?.id === "string" && typeof card.name === "string" && typeof card.localId === "string"
    && typeof card.set?.id === "string" && typeof card.set.name === "string" && typeof card.image === "string"
    && maultImageTextKey(card.name) === maultImageTextKey(copy.name)
    && maultImageTextKey(card.set.id) === maultImageTextKey(copy.setCode)
    && (!copy.setName || maultImageTextKey(card.set.name) === maultImageTextKey(copy.setName))
    && maultNumberKey(card.localId) === maultNumberKey(parts[0])
    && (parts.length === 1 || (Number.isSafeInteger(card.set.cardCount?.official) && maultNumberKey(String(card.set.cardCount!.official)) === maultNumberKey(parts[1])));
}
export async function resolveMaultImage(copy: MaultIntakeCopy, fetcher: Fetcher = fetch): Promise<MaultResolvedImage> {
  if (copy.sourceGame !== "pokemon") error("Catalogo japones requiere verificacion manual de imagen.");
  if (copy.stamp) error("La imagen de una estampa requiere confirmacion manual.");
  if (!copy.name || !copy.number || !copy.setCode || !copy.language || !copy.finish) error("Faltan datos para identificar nombre, numero, expansion, idioma o acabado.");
  const language = copy.sourceLanguage.toLowerCase();
  const root = `https://api.tcgdex.net/v2/${encodeURIComponent(language)}/cards`;
  let card: ImageCard | null = null;
  try {
    const direct = await json(new URL(`${root}/${encodeURIComponent(copy.cardId)}`), fetcher) as ImageCard;
    if (direct?.id === copy.cardId && matchesImageCard(copy, direct)) card = direct;
  } catch (failure) { if (!(failure instanceof ProviderHttpError) || failure.status !== 404) throw failure; }
  if (!card) {
    const query = new URL(root);
    query.searchParams.set("name", "eq:" + copy.name.replace(/[’‘]/g, "'"));
    query.searchParams.set("set.id", "eq:" + copy.setCode);
    query.searchParams.set("pagination:itemsPerPage", "100");
    const summaries = await json(query, fetcher) as Array<{id?: unknown; name?: unknown; localId?: unknown}>;
    if (!Array.isArray(summaries) || summaries.length >= 100) error("No se puede acreditar una coincidencia unica del catalogo.");
    const candidates = [...new Set(summaries.filter(c => typeof c?.id === "string" && typeof c.name === "string" && typeof c.localId === "string"
      && maultImageTextKey(c.name) === maultImageTextKey(copy.name) && maultNumberKey(c.localId) === maultNumberKey(copy.number.split("/")[0])).map(c => c.id as string))];
    if (candidates.length !== 1) error("No hay una coincidencia unica para nombre, numero y expansion. Revisa la identidad.");
    const detail = await json(new URL(`${root}/${encodeURIComponent(candidates[0])}`), fetcher) as ImageCard;
    if (detail?.id !== candidates[0] || !matchesImageCard(copy, detail)) error("El catalogo no coincide exactamente con nombre, numero, expansion e idioma.");
    card = detail;
  }
  const imageUrl = await verifyMaultImage(`${card.image}/high.webp`, language, fetcher);
  return { imageUrl, name: card.name, expansion: card.set.name, verifiedFingerprint: maultCopyFingerprint(copy), verifiedBy: "tcgdex" };
}
