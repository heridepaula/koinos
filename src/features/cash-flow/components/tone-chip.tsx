import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import type { HealthTone } from "../domain/insights";

/** O selo do semáforo: ponto e texto na cor do tom, sobre um tingimento leve (nunca só a cor). */
export function ToneChip({ tone, children }: { tone: HealthTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-footnote font-semibold",
        tone === "gain" && "bg-gain/6 text-gain dark:bg-gain/8",
        tone === "warn" && "bg-warn/8 text-warn dark:bg-warn/10",
        tone === "loss" && "bg-loss/6 text-loss dark:bg-loss/8",
      )}
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {children}
    </span>
  );
}

/** A cor de barra de cada tom. */
export const TONE_BAR: Record<HealthTone, string> = {
  gain: "bg-gain",
  warn: "bg-warn",
  loss: "bg-loss",
};
