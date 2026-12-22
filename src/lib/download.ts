import { sanitizeFilenameForDownload } from "@/lib/export-filename";

/** Hands `json` to the browser as a file. */
export function downloadJson(filename: string, json: unknown): void {
  const blob = new Blob([JSON.stringify(json, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = sanitizeFilenameForDownload(filename);
  a.click();
  URL.revokeObjectURL(url);
}
