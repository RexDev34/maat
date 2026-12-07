import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LIMIT_LABELS, PLAN_NAMES, type FeatureKey, type MeteredLimitKey } from '@maat/plans';
import { usePlan } from './PlanContext';

const BRAND = '#1ABE91';

/** Barrera para funciones fuera del plan (solo UX; el servidor es quien bloquea). Diseno final: Agy. */
export function PlanGate({ feature, children, onUpgrade }: { feature: FeatureKey; children: ReactNode; onUpgrade?: () => void }) {
  const { can, view } = usePlan();
  if (can(feature)) return <>{children}</>;
  return (
    <View style={styles.card} accessibilityRole="summary">
      <Text style={styles.title}>Disponible desde {view ? PLAN_NAMES[view.minimumPlanFor(feature)] : ''}</Text>
      <Text style={styles.muted}>Mejora tu plan para usar esta función. Tus datos se conservan.</Text>
      {onUpgrade && (
        <Pressable accessibilityRole="button" onPress={onUpgrade} style={styles.button}>
          <Text style={styles.buttonText}>Mejorar plan</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Barra de uso con aviso al 80% y bloqueo al 100%. */
export function UsageMeter({ limitKey }: { limitKey: MeteredLimitKey }) {
  const { view } = usePlan();
  if (!view) return null;
  const s = view.limitState(limitKey);
  const pct = s.unlimited ? 0 : Math.min(100, Math.round(s.ratio * 100));
  const color = s.status === 'blocked' ? '#DC2626' : s.status === 'warning' ? '#D97706' : BRAND;
  return (
    <View style={styles.meter}>
      <View style={styles.row}>
        <Text style={styles.label}>{LIMIT_LABELS[limitKey]}</Text>
        <Text style={styles.muted}>
          {s.used} / {s.unlimited ? 'Ilimitado' : s.limit}
        </Text>
      </View>
      <View
        style={styles.track}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: pct }}
      >
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: color }]} />
      </View>
      {s.message && s.status !== 'ok' && s.limit > 1 ? <Text style={[styles.small, { color }]}>{s.message}</Text> : null}
    </View>
  );
}

/** Banner de la prueba de Pro con dias restantes. */
export function TrialBanner() {
  const { status } = usePlan();
  if (!status?.trial.active) return null;
  const d = status.trial.daysRemaining;
  return (
    <View style={[styles.card, { borderColor: BRAND }]}>
      <Text>Te {d === 1 ? 'queda 1 día' : `quedan ${d} días`} de Pro. Al terminar pasas a Free y conservas todo.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, padding: 16, gap: 8 },
  title: { fontWeight: '700', fontSize: 16 },
  muted: { color: '#6B7280' },
  small: { fontSize: 12 },
  button: { backgroundColor: BRAND, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 16, alignSelf: 'flex-start' },
  buttonText: { color: '#06281E', fontWeight: '700' },
  meter: { gap: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { textTransform: 'capitalize' },
  track: { height: 8, borderRadius: 999, backgroundColor: '#E5E7EB', overflow: 'hidden' },
  fill: { height: '100%' },
});
