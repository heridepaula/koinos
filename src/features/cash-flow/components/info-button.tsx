"use client";

import { InfoIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/shared/ui/responsive-dialog";

/**
 * O "ⓘ" dos cards do fluxo de caixa, nas duas telas: a explicação sai do card e abre sob demanda
 * (folha no iPhone, diálogo na mesa), para o card mostrar só o número.
 */
export function InfoButton({
  title,
  label,
  className,
  children,
}: {
  title: string;
  /** Nome do botão para leitor de tela, como "Sobre o ritmo de gastos". */
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label={label}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn("-my-2 -mr-2 text-muted-foreground", className)}
      >
        <InfoIcon />
      </Button>
      <ResponsiveDialog open={open} onOpenChange={setOpen}>
        <ResponsiveDialogContent className="sm:max-w-md">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>{title}</ResponsiveDialogTitle>
          </ResponsiveDialogHeader>
          <ResponsiveDialogBody className="grid content-start gap-3 text-subheadline text-muted-foreground">
            {children}
          </ResponsiveDialogBody>
        </ResponsiveDialogContent>
      </ResponsiveDialog>
    </>
  );
}
