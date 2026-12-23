import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import type {} from "../../../vendor/ewo/elements/react";
import type {} from "@/types/feedback-element";
import "../../../vendor/ewo/elements/choice.js";
import "../../../vendor/ewo/elements/segmented.js";
import "../../../vendor/ewo/elements/settings-basics.js";
import "../../../vendor/ewo/elements/settings-sections.js";
import "../../../vendor/ewo/elements/sheet.js";
import "../../../vendor/ewo/elements/slider.js";
import "../../../vendor/ewo/elements/switch.js";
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
import { ShortcutList } from "@/components/planner/ShortcutList";
import { RestoreDialog } from "@/components/settings/RestoreDialog";
import { Button } from "@/components/ui/button";
import { useSettings } from "@/hooks/use-settings";
import { useSidebarCollapsed } from "@/hooks/use-sidebar-collapsed";
import { useTheme } from "@/hooks/use-theme";
import { APP_STORAGE_PREFIX, collectAppStorageKeys, resetApp } from "@/lib/app-reset";
import { downloadBackup, lastBackup } from "@/lib/full-backup";
import { PALETTES, PALETTE_IDS, type Palette } from "@/lib/palettes";
import { SHORTCUTS } from "@/lib/shortcuts";
import type { PlannerView, ViewOptions } from "@/types/planner";
import { SETTINGS_WORDS } from "./words";

interface SettingsSheetProps {
  open: boolean;
  onClose: () => void;
  /** Left out where there's no room to take the tour in. */
  onTakeTour?: () => void;
  /** On a phone nothing can be edited, so what only concerns editing is left out. */
  viewOnly?: boolean;
}

/**
 * Settings, in sections (Folio's sheet and <ewo-settings-sections>): a list with pages on a phone,
 * tabs on a computer. Everything applies at once and is remembered. The quick options on the canvas
 * change the same values (hooks/use-settings.ts).
 */
export function SettingsSheet({ open, onClose, onTakeTour, viewOnly }: SettingsSheetProps) {
  const { settings, update, updateView } = useSettings();
  const { choice: theme, setTheme, palette, setPalette } = useTheme();
  const sidebar = useSidebarCollapsed();
  const [resetting, setResetting] = useState(false);
  const { lang, view } = settings;
  const w = SETTINGS_WORDS[lang];

  /** A switch for one of the view options. */
  const option = (key: keyof ViewOptions, label: string, hint?: string) => (
    <Row key={key}>
      <ewo-switch
        row
        tone="accent"
        checked={view[key] as boolean}
        onchange={(e) => updateView({ [key]: e.detail.checked })}
      >
        {label}
        {hint && <span slot="hint">{hint}</span>}
      </ewo-switch>
    </Row>
  );
  const percent = (n: number) => `${Math.round(n * 100)} %`;
  const on = (...pairs: [boolean, string][]) =>
    pairs
      .filter(([is]) => is)
      .map(([, name]) => name)
      .join(" · ") || w.nothing;

  const [restoring, setRestoring] = useState(false);
  const [backedUp, setBackedUp] = useState(lastBackup);
  const backUp = () => {
    downloadBackup();
    setBackedUp(lastBackup());
    toast.success(w.backupDone);
  };
  const backupHint = `${w.backupHint}. ${
    backedUp ? w.lastBackup(backedUp.toLocaleDateString(lang, { dateStyle: "medium" })) : w.noBackup
  }`;

  // Read when the sheet opens, not on every change behind it.
  const used = useMemo(() => (open ? usedSpace(lang) : ""), [open, lang]);

  return (
    <>
      <ewo-sheet wide open={open} label={w.settings} onclose={onClose}>
        <span slot="heading">{w.settings}</span>
        <ewo-settings-sections>
          <section
            data-section="general"
            data-name={w.general}
            data-summary={`${w.languages[settings.langChoice]} · ${w.themes[theme]} · ${w.palettes[palette]}`}
          >
            <ewo-settings-basics
              language={settings.langChoice}
              theme={theme}
              onlanguage-change={(e) => update({ langChoice: e.detail.value })}
              ontheme-change={(e) => setTheme(e.detail.value)}
            />
            <Row label={w.palette} hint={w.paletteHint} stacked>
              <ewo-choice
                size="sm"
                layout="wrap"
                tone="accent"
                label={w.palette}
                value={palette}
                options={PALETTE_IDS.map((id) => ({
                  value: id,
                  label: w.palettes[id],
                  swatch: PALETTES[id].swatch,
                }))}
                onchange={(e) => setPalette(e.detail.value as Palette)}
              />
            </Row>
            <Row>
              <ewo-switch
                row
                tone="accent"
                checked={settings.quickEntry}
                onchange={(e) => update({ quickEntry: e.detail.checked })}
              >
                {w.quickEntry}
                <span slot="hint">{w.quickEntryHint}</span>
              </ewo-switch>
            </Row>
          </section>

          <section
            data-section="plan"
            data-name={w.plan}
            data-summary={on([view.grid, w.grid], [view.flooring, w.flooring])}
          >
            <Row label={w.opensIn}>
              <ewo-segmented
                tone="accent"
                label={w.opensIn}
                value={settings.defaultView}
                options={[
                  { value: "2d", label: "2D" },
                  { value: "3d", label: "3D" },
                ]}
                onchange={(e) => update({ defaultView: e.detail.value as PlannerView })}
              />
            </Row>
            <Row label={w.startZoom} hint={w.startZoomHint} stacked>
              <ewo-slider
                label={w.startZoom}
                min={0.5}
                max={2}
                step={0.05}
                mark={1}
                value={settings.defaultZoom}
                format={percent}
                onchange={(e) => update({ defaultZoom: e.detail.value })}
              />
              <output>{percent(settings.defaultZoom)}</output>
            </Row>
            {option("grid", w.grid)}
            {option("flooring", w.flooring)}
            {option("sizes", w.sizes, w.sizesHint)}
            {option("wallNumbers", w.wallNumbers, w.wallNumbersHint)}
            {!viewOnly && option("optionsPanel", w.optionsPanel, w.optionsPanelHint)}
            {!viewOnly && (
              <Row>
                <ewo-switch
                  row
                  tone="accent"
                  checked={!sidebar.collapsed}
                  onchange={() => sidebar.toggle()}
                >
                  {w.sidebar}
                </ewo-switch>
              </Row>
            )}
          </section>

          {!viewOnly && (
            <section
              data-section="moving"
              data-name={w.moving}
              data-summary={on([view.snap, w.snap], [settings.collisionDefault, w.collisionShort])}
            >
              {option("snap", w.snap, w.snapHint)}
              {view.snap && option("guides", w.guides, w.guidesHint)}
              <Row>
                <ewo-switch
                  row
                  tone="accent"
                  checked={settings.collisionDefault}
                  onchange={(e) => update({ collisionDefault: e.detail.checked })}
                >
                  {w.collision}
                  <span slot="hint">{w.collisionHint}</span>
                </ewo-switch>
              </Row>
            </section>
          )}

          <section
            data-section="home"
            data-name={w.home}
            data-summary={on([view.homeFurniture, w.furniture], [view.homeFlooring, w.flooring])}
          >
            {option("homeFurniture", w.furniture)}
            {option("homeFlooring", w.flooring)}
            {option("homeLabels", w.names)}
            {option("homeDimensions", w.dimensions)}
          </section>

          <section
            data-section="three"
            data-name={w.three}
            data-summary={on([view.sunlight, w.sunlight], [view.lighting, w.lighting])}
          >
            {option("sunlight", w.sunlight)}
            {view.sunlight && (
              <Row label={w.sunAngle} stacked>
                <ewo-slider
                  label={w.sunAngle}
                  max={360}
                  step={5}
                  unit="°"
                  value={view.sunAngle}
                  onchange={(e) => updateView({ sunAngle: e.detail.value })}
                />
                <output>{view.sunAngle}°</output>
              </Row>
            )}
            {option("lighting", w.lighting, w.lightingHint)}
            {option("flooring3d", w.flooring)}
            {option("ceiling3d", w.ceiling)}
            {option("labels3d", w.names)}
            <Row label={w.wallFade} hint={w.wallFadeHint} stacked>
              <ewo-slider
                label={w.wallFade}
                max={1}
                step={0.05}
                value={view.wallFade}
                format={percent}
                onchange={(e) => updateView({ wallFade: e.detail.value })}
              />
              <output>{percent(view.wallFade)}</output>
            </Row>
          </section>

          <section data-section="data" data-name={w.data} data-summary={used}>
            <p>{w.dataText}</p>
            <Row label={w.used}>
              <output>{used}</output>
            </Row>
            <Row label={w.backup} hint={backupHint}>
              <Button variant="outline" size="sm" onClick={backUp}>
                {w.backupButton}
              </Button>
            </Row>
            <Row label={w.restore} hint={w.restoreHint}>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onClose();
                  setRestoring(true);
                }}
              >
                {w.restoreButton}
              </Button>
            </Row>
            <p>{w.privacyText}</p>
            <div className="settings-action">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  // The sheet is in the browser's top layer: nothing could open above it.
                  onClose();
                  setResetting(true);
                }}
                className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                {w.reset}
              </Button>
              <p>{w.resetHint}</p>
            </div>
          </section>

          <section
            data-section="help"
            data-name={w.help}
            data-summary={viewOnly ? w.imprint : w.helpSummary}
          >
            {onTakeTour && !viewOnly && (
              <Row label={w.tour} hint={w.tourHint}>
                <Button variant="outline" size="sm" onClick={onTakeTour}>
                  {w.tourStart}
                </Button>
              </Row>
            )}
            {/* Dashboard's (index.html); hidden until its script has come. */}
            <div className="settings-feedback">
              <ewo-feedback />
            </div>
            <Row label={w.imprint}>
              <a href="https://ewolution.cloud/imprint/" target="_blank" rel="noreferrer">
                ewolution.cloud
              </a>
            </Row>
            {!viewOnly && (
              <>
                {(["room", "home", "three"] as const).map((view) => (
                  <Fragment key={view}>
                    <h4>{SHORTCUTS[lang][view].title}</h4>
                    <ShortcutList lang={lang} view={view} />
                  </Fragment>
                ))}
              </>
            )}
          </section>
        </ewo-settings-sections>
      </ewo-sheet>

      <RestoreDialog lang={lang} open={restoring} onOpenChange={setRestoring} />

      <AlertDialog open={resetting} onOpenChange={setResetting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{w.resetTitle}</AlertDialogTitle>
            <AlertDialogDescription>{w.resetText}</AlertDialogDescription>
          </AlertDialogHeader>
          <Button variant="outline" onClick={backUp}>
            <Download className="mr-2 h-4 w-4" />
            {w.backupFirst}
          </Button>
          <AlertDialogFooter>
            <AlertDialogCancel>{w.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => resetApp()}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {w.resetConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** One line of a section: a switch of its own, or a label with its control. */
function Row({
  label,
  hint,
  stacked,
  children,
}: {
  label?: string;
  hint?: string;
  stacked?: boolean;
  children: ReactNode;
}) {
  if (!label) return <div className="settings-row">{children}</div>;
  return (
    <div className="settings-row" data-stacked={stacked || undefined}>
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <div>{children}</div>
    </div>
  );
}

/** What this app keeps in the browser, for people: "0.4 MB". Text is stored two bytes a letter. */
function usedSpace(lang: "en" | "de"): string {
  const bytes = collectAppStorageKeys(window.localStorage)
    .filter((key) => key.startsWith(APP_STORAGE_PREFIX))
    .reduce((n, key) => n + 2 * (key.length + (window.localStorage.getItem(key)?.length ?? 0)), 0);
  const mb = bytes / 1024 / 1024;
  const text = mb < 0.1 ? `${Math.ceil(bytes / 1024)} KB` : `${mb.toFixed(1)} MB`;
  return lang === "de" ? text.replace(".", ",") : text;
}
