/** Marca "Hecho con MAAT": solo cuando el plan tiene brandingWatermark (Free). */
export function MadeWithMaat({ show, className = '' }: { show: boolean; className?: string }) {
  if (!show) return null;
  return (
    <a
      href="https://maat.app"
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline ${className}`}
    >
      Hecho con MAAT
    </a>
  );
}
