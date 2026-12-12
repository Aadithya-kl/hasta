/** A confidence bar with the percentage as text (never colour alone). */
export function Meter({
  label,
  value,
  threshold,
}: {
  label: string;
  value: number;
  threshold?: number;
}) {
  const pct = Math.round(value * 100);
  const passes = threshold === undefined || value >= threshold;
  return (
    <div className="meter" role="group" aria-label={`${label}: ${pct}%`}>
      <div className="meter-label">
        <span>{label}</span>
        <span>
          {pct}%{threshold !== undefined && (passes ? ' ✓' : '')}
        </span>
      </div>
      <div className="meter-track" aria-hidden="true">
        <div className={`meter-fill${passes ? ' pass' : ''}`} style={{ width: `${pct}%` }} />
        {threshold !== undefined && (
          <div className="meter-threshold" style={{ left: `${threshold * 100}%` }} />
        )}
      </div>
    </div>
  );
}
