import type { MaultReadPageResult } from "@ultimoturno/domain";
import type { ApiOptions } from "./admin-api.js";

/** Sequential writes: checkpoints survive failures; never retries an uncertain POST. */
export async function readAllMault(
  request: <T>(path: string, options?: ApiOptions) => Promise<T>,
  progress: (pages: number, copies: number) => void,
  stopped: () => boolean,
) {
  let pages = 0, copies = 0;
  while (!stopped()) {
    const result = await request<MaultReadPageResult>("/integrations/mault/read", { method: "POST" });
    if (result.imported !== 0 || !Number.isSafeInteger(result.staged) || result.staged < 0 || typeof result.more !== "boolean") {
      throw new Error("Respuesta de lectura inesperada. Actualiza Mault antes de continuar.");
    }
    pages++; copies += result.staged;
    progress(pages, copies);
    if (!result.more) return { complete: true, pages, copies };
  }
  return { complete: false, pages, copies };
}
