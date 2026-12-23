import { DoorOpen, Home as HomeIcon, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Lang } from "@/types/planner";
import type { NewPlanOption } from "./use-new-plan";

interface NewPlanProps {
  lang: Lang;
  room: NewPlanOption[];
  home: NewPlanOption[];
}

/** The one "New" button above your plans. */
export function NewPlanMenu({ lang, room, home }: NewPlanProps) {
  const de = lang === "de";
  const entries = (options: NewPlanOption[]) =>
    options.map((o) => (
      <DropdownMenuItem key={o.title} onClick={o.onSelect} className="gap-3 py-2">
        <o.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span>
          <span className="block text-sm font-medium">{o.title}</span>
          <span className="block text-xs text-muted-foreground">{o.description}</span>
        </span>
      </DropdownMenuItem>
    ));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button className="shrink-0 gap-1.5">
          <Plus className="h-4 w-4" />
          {de ? "Neu" : "New"}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>{de ? "Zuhause" : "Home"}</DropdownMenuLabel>
        {entries(home)}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{de ? "Einzelner Raum" : "Single room"}</DropdownMenuLabel>
        {entries(room)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The same ways to start, laid out, for a dashboard with nothing on it yet. */
export function NewPlanCards({ lang, room, home }: NewPlanProps) {
  const de = lang === "de";
  const cards = [
    {
      icon: DoorOpen,
      title: de ? "Einzelnen Raum erstellen" : "Create a Single Room",
      text: de ? "Ein Zimmer, direkt einrichten." : "One room, ready to furnish right away.",
      options: room,
    },
    {
      icon: HomeIcon,
      title: de ? "Erstelle ein Zuhause" : "Create a Home",
      text: de
        ? "Eine Wohnung oder ein Haus, mit einer oder mehreren Etagen."
        : "A flat or a house, with one floor or several.",
      options: home,
    },
  ];
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {cards.map((card) => (
        <Card key={card.title}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <card.icon className="h-5 w-5 text-primary" />
              {card.title}
            </CardTitle>
            {/* Two lines in either language, so both cards' buttons line up. */}
            <CardDescription className="min-h-10">{card.text}</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3">
            {card.options.map((o) => (
              <button
                key={o.title}
                type="button"
                onClick={o.onSelect}
                className="flex items-center gap-3 rounded-lg border p-3 text-left transition-colors hover:border-primary/40 hover:bg-accent"
              >
                <o.icon className="h-5 w-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{o.title}</span>
                  <span className="block text-xs text-muted-foreground">{o.description}</span>
                </span>
              </button>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
