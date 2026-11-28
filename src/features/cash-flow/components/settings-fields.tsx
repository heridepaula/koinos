import { MoneyInput } from "@/shared/components/money-input";
import { formatMonth } from "@/shared/lib/format";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { NativeSelect } from "@/shared/ui/native-select";
import { Switch } from "@/shared/ui/switch";

// Só usado dentro de componentes de cliente (o início e o "Configurar"): sem "use client" próprio.

/** Os campos da configuração, compartilhados pelo início e pelo "Configurar" (spec §9.1). */
export type SettingsDraft = {
  startMonth: string;
  monthlyBudget: number | null;
  reserveStart: number;
  autoCoverDeficit: boolean;
};

export function SettingsFields({
  draft,
  onChange,
  months,
  idPrefix,
}: {
  draft: SettingsDraft;
  onChange: (next: SettingsDraft) => void;
  /** Os meses que podem ser o início, do mais novo ao mais velho. */
  months: readonly string[];
  idPrefix: string;
}) {
  const set = <K extends keyof SettingsDraft>(key: K, value: SettingsDraft[K]) =>
    onChange({ ...draft, [key]: value });
  return (
    <FieldGroup className="grid gap-4 @min-[560px]/settings:grid-cols-2">
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-start`}>Começar o controle em</FieldLabel>
        <NativeSelect
          id={`${idPrefix}-start`}
          value={draft.startMonth}
          onChange={(event) => set("startMonth", event.target.value)}
          wrapperClassName="w-full"
          className="w-full"
        >
          {months.map((month) => (
            <option key={month} value={month}>
              {formatMonth(month)}
            </option>
          ))}
        </NativeSelect>
        <FieldDescription>Nada antes dele conta, nem os proventos.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-budget`}>Teto de gastos por mês</FieldLabel>
        <MoneyInput
          id={`${idPrefix}-budget`}
          allowEmpty
          placeholder="0,00"
          defaultValue={draft.monthlyBudget}
          onValueChange={(value) => set("monthlyBudget", value)}
        />
        <FieldDescription>Em branco, sem ritmo diário.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-reserve`}>Reserva de emergência no início</FieldLabel>
        <MoneyInput
          id={`${idPrefix}-reserve`}
          defaultValue={draft.reserveStart}
          onValueChange={(value) => set("reserveStart", value ?? 0)}
        />
        <FieldDescription>O saldo da reserva no começo do mês de início.</FieldDescription>
      </Field>
      <Field orientation="horizontal" className="self-center">
        <Switch
          id={`${idPrefix}-cover`}
          checked={draft.autoCoverDeficit}
          onCheckedChange={(checked) => set("autoCoverDeficit", checked)}
        />
        <FieldLabel htmlFor={`${idPrefix}-cover`} className="font-normal">
          A reserva cobre o mês que fechar no vermelho
        </FieldLabel>
      </Field>
    </FieldGroup>
  );
}
