import { useEffect } from "react";
import { toast } from "sonner";
import { downloadJson } from "@/lib/download";
import { loadSettings } from "@/lib/settings";
import { onSaveFailure } from "@/lib/storage";

const TOAST_ID = "save-failed";

/**
 * Says so when a save didn't go through, with the unsaved work to download. Stays until a save
 * succeeds again. Mounted once, in the root.
 */
export function SaveFailedNotice() {
  useEffect(
    () =>
      onSaveFailure((backup) => {
        if (backup === undefined) {
          toast.dismiss(TOAST_ID);
          return;
        }
        const de = loadSettings().lang === "de";
        toast.error(de ? "Nicht gespeichert" : "Not saved", {
          id: TOAST_ID,
          duration: Infinity,
          description: de
            ? "Der Speicher dieses Browsers ist voll oder gesperrt. Lade eine Kopie herunter, bevor du die Seite verlässt. Platz wird frei, wenn du Räume löschst, die du nicht mehr brauchst."
            : "This browser's storage is full or blocked. Download a copy before you leave this page. Deleting rooms you no longer need makes space.",
          action: backup
            ? {
                label: de ? "Kopie laden" : "Download a copy",
                onClick: (event) => {
                  event.preventDefault();
                  downloadJson(backup.filename, backup.json);
                },
              }
            : undefined,
        });
      }),
    [],
  );
  return null;
}
