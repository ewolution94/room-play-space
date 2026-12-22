import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { downloadJson } from "@/lib/download";
import { buildExportFilename } from "@/lib/export-filename";
import { loadUnreadable, removeUnreadable } from "@/lib/unreadable";
import type { Lang } from "@/types/planner";

/**
 * Saved entries that can't be opened (lib/saved-data.ts keeps them in the store). Shown only when
 * there are any: they'd otherwise be missing without a word.
 */
export function UnreadableNotice({ lang }: { lang: Lang }) {
  const [entries, setEntries] = useState<unknown[]>([]);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => setEntries(loadUnreadable()), []);
  if (entries.length === 0) return null;

  const de = lang === "de";
  const n = entries.length;
  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm sm:flex-row sm:items-center"
    >
      <TriangleAlert className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {de
            ? n === 1
              ? "Ein gespeicherter Eintrag lässt sich nicht öffnen"
              : `${n} gespeicherte Einträge lassen sich nicht öffnen`
            : n === 1
              ? "One saved entry can't be opened"
              : `${n} saved entries can't be opened`}
        </p>
        <p className="text-muted-foreground">
          {de
            ? "Die Daten sind beschädigt, aber noch hier. Alles andere ist in Ordnung."
            : "The data is damaged but still here. Everything else is fine."}
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => downloadJson(buildExportFilename("planum-damaged"), entries)}
        >
          {de ? "Herunterladen" : "Download"}
        </Button>
        <Button variant="outline" size="sm" onClick={() => setConfirming(true)}>
          {de ? "Entfernen" : "Remove"}
        </Button>
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {de ? "Beschädigte Daten entfernen?" : "Remove the damaged data?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {de
                ? "Deine übrigen Räume bleiben. Die beschädigten Daten lassen sich danach nicht wiederherstellen."
                : "Your other rooms stay. The damaged data can't be brought back afterwards."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{de ? "Abbrechen" : "Cancel"}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                removeUnreadable();
                setEntries(loadUnreadable());
              }}
            >
              {de ? "Entfernen" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
