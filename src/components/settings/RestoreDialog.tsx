import { useId, useState } from "react";
import { FileUp, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { previewRestore, readBackup, restoreBackup, type ReadBackup } from "@/lib/full-backup";
import type { Lang } from "@/types/planner";

const WORDS = {
  en: {
    title: "Restore a backup",
    text: "Pick the file you downloaded with “Back up everything”. What's in it is added; nothing here is overwritten.",
    pick: "Choose a backup file",
    another: "Choose another file",
    wrong:
      "This isn't a PLANUM backup. A single home or room comes in through New or its File menu.",
    from: (date: string) => `Backup from ${date}`,
    homes: (n: number) => (n === 1 ? "1 home" : `${n} homes`),
    rooms: (n: number) => (n === 1 ? "1 single room" : `${n} single rooms`),
    catalog: (n: number) => (n === 1 ? "1 item of your catalog" : `${n} items of your catalog`),
    copies: (n: number) =>
      n === 1
        ? "1 plan has changed here since: the older version comes back as a copy."
        : `${n} plans have changed here since: the older versions come back as copies.`,
    known: "Everything in it is here already.",
    damaged: (n: number) =>
      n === 1
        ? "1 entry is damaged and is left out."
        : `${n} entries are damaged and are left out.`,
    cancel: "Cancel",
    restore: "Restore",
    full: "It doesn't fit: this browser's storage is full. Nothing was changed.",
  },
  de: {
    title: "Sicherung wiederherstellen",
    text: "Wähle die Datei, die du mit „Alles sichern“ heruntergeladen hast. Ihr Inhalt kommt dazu, hier wird nichts überschrieben.",
    pick: "Sicherungsdatei wählen",
    another: "Andere Datei wählen",
    wrong:
      "Das ist keine PLANUM-Sicherung. Ein einzelnes Zuhause oder ein Raum kommt über „Neu“ oder das Menü „Datei“ herein.",
    from: (date: string) => `Sicherung vom ${date}`,
    homes: (n: number) => (n === 1 ? "1 Zuhause" : `${n} Zuhause`),
    rooms: (n: number) => (n === 1 ? "1 einzelner Raum" : `${n} einzelne Räume`),
    catalog: (n: number) => (n === 1 ? "1 Objekt deines Katalogs" : `${n} Objekte deines Katalogs`),
    copies: (n: number) =>
      n === 1
        ? "1 Plan hat sich hier seitdem geändert: Die ältere Fassung kommt als Kopie zurück."
        : `${n} Pläne haben sich hier seitdem geändert: Die älteren Fassungen kommen als Kopien zurück.`,
    known: "Alles darin ist schon hier.",
    damaged: (n: number) =>
      n === 1
        ? "1 Eintrag ist beschädigt und wird ausgelassen."
        : `${n} Einträge sind beschädigt und werden ausgelassen.`,
    cancel: "Abbrechen",
    restore: "Wiederherstellen",
    full: "Das passt nicht: Der Speicher dieses Browsers ist voll. Es wurde nichts geändert.",
  },
};

/** Picking a backup file, seeing what it would bring, and bringing it (lib/full-backup.ts). */
export function RestoreDialog({
  lang,
  open,
  onOpenChange,
}: {
  lang: Lang;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const w = WORDS[lang];
  const input = useId();
  const [picked, setPicked] = useState<ReadBackup | "wrong" | null>(null);
  const backup = picked === "wrong" ? null : picked;
  const result = backup && previewRestore(backup, lang);
  const changes = !!result && result.added + result.copies + result.newCatalog > 0;

  const change = (next: boolean) => {
    if (!next) setPicked(null);
    onOpenChange(next);
  };
  const read = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPicked(readBackup(JSON.parse(await file.text())) ?? "wrong");
    } catch {
      setPicked("wrong");
    }
  };
  const restore = () => {
    if (!backup) return;
    if (!restoreBackup(backup, lang)) {
      toast.error(w.full);
      return;
    }
    // A full load: settings, theme and catalogue are read once, when the page starts.
    window.location.assign("/dashboard");
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{w.title}</DialogTitle>
          <DialogDescription>{w.text}</DialogDescription>
        </DialogHeader>

        <label
          htmlFor={input}
          className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-3 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-ring hover:border-primary/60 hover:bg-accent"
        >
          <FileUp className="h-4 w-4 text-primary" />
          {picked ? w.another : w.pick}
          <input
            id={input}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(e) => {
              void read(e.target.files?.[0]);
              // So the same file can be picked again.
              e.target.value = "";
            }}
          />
        </label>

        <div role="status" className="space-y-2 text-sm empty:hidden">
          {picked === "wrong" && <Note>{w.wrong}</Note>}
          {backup && result && (
            <>
              <div className="rounded-lg bg-muted px-4 py-3">
                {backup.savedAt && (
                  <p className="font-medium">
                    {w.from(
                      backup.savedAt.toLocaleString(lang, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }),
                    )}
                  </p>
                )}
                <p className="text-muted-foreground">
                  {[
                    w.homes(backup.homes.length),
                    w.rooms(backup.rooms.length),
                    ...(backup.catalog.length > 0 ? [w.catalog(backup.catalog.length)] : []),
                  ].join(" · ")}
                </p>
              </div>
              {result.copies > 0 && <p>{w.copies(result.copies)}</p>}
              {!changes && <p>{w.known}</p>}
              {backup.damaged > 0 && <Note>{w.damaged(backup.damaged)}</Note>}
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => change(false)}>
            {w.cancel}
          </Button>
          <Button onClick={restore} disabled={!changes}>
            {w.restore}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
      <span>{children}</span>
    </p>
  );
}
