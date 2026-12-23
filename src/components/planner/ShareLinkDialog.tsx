import React, { useEffect, useRef, useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TranslationStrings } from "@/lib/planner-translations";
import { LONG_LINK, encodeShare, shareUrl, type ShareKind } from "@/lib/share";

interface ShareLinkDialogProps {
  t: TranslationStrings;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind?: ShareKind;
  /** The plan as it is right now; read once each time the dialog opens. */
  buildPayload: () => unknown;
}

/** The link to a copy of this room or home (lib/share.ts), ready to copy. */
export function ShareLinkDialog({
  t,
  kind = "room",
  open,
  onOpenChange,
  buildPayload,
}: ShareLinkDialogProps) {
  const [url, setUrl] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // Read at open time, not a dependency: the function is new on every render, and re-encoding
  // the room each time would only make the link flicker.
  const build = useRef(buildPayload);
  build.current = buildPayload;

  useEffect(() => {
    if (!open) {
      setUrl(null);
      return;
    }
    let cancelled = false;
    void encodeShare(build.current(), kind).then((encoded) => {
      if (!cancelled) setUrl(shareUrl(window.location.origin, encoded));
    });
    return () => {
      cancelled = true;
    };
  }, [open, kind]);

  const title = kind === "home" ? t.shareTitleHome : t.shareTitle;
  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t.shareCopied);
    } catch {
      // Clipboard access can be refused (permissions, an insecure origin): hand it over to the
      // user's own copy instead.
      input.current?.focus();
      input.current?.select();
      toast.error(t.shareCopyFailed);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{kind === "home" ? t.shareBodyHome : t.shareBody}</DialogDescription>
        </DialogHeader>
        <Input
          ref={input}
          readOnly
          value={url ?? ""}
          aria-label={title}
          onFocus={(e) => e.currentTarget.select()}
          className="font-mono text-xs"
        />
        {url && url.length > LONG_LINK && (
          <p className="text-sm text-muted-foreground">{t.shareLong}</p>
        )}
        <DialogFooter>
          <Button onClick={copy} disabled={!url}>
            <Copy className="mr-1.5 h-4 w-4" />
            {t.shareCopy}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
