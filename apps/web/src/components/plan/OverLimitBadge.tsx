import { LIMIT_LABELS, type NumericLimitKey } from '@maat/plans';

/** Registro visible pero en solo lectura porque excede el plan (nunca se borra). */
export function overLimitReason(record: { overLimit?: boolean; overLimitReason?: string } | null | undefined): string | null {
  if (!record?.overLimit) return null;
  const key = record.overLimitReason as NumericLimitKey | undefined;
  const label = key && key in LIMIT_LABELS ? LIMIT_LABELS[key] : 'registros';
  return `Solo lectura: tu plan actual excede el límite de ${label}. Mejora tu plan o libera espacio para editarlo.`;
}

export function OverLimitBadge({ record }: { record: { overLimit?: boolean; overLimitReason?: string } }) {
  const reason = overLimitReason(record);
  if (!reason) return null;
  return (
    <span
      title={reason}
      aria-label={reason}
      className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300"
    >
      Solo lectura
    </span>
  );
}
