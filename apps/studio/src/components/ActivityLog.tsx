import { t } from '../i18n';
import { useSnapshot } from '../state/studio-context';

/** Recent events. Polite live region so screen readers hear recognised gestures. */
export function ActivityLog() {
  const { log } = useSnapshot();
  return (
    <section className="activity" aria-labelledby="activity-heading">
      <h2 id="activity-heading">{t('log.heading')}</h2>
      <ol aria-live="polite" aria-relevant="additions">
        {log.length === 0 && <li className="meta">{t('log.empty')}</li>}
        {log.slice(0, 12).map((entry) => (
          <li key={entry.id} className={`log-${entry.kind}`}>
            <time dateTime={new Date(entry.at).toISOString()}>
              {new Date(entry.at).toLocaleTimeString()}
            </time>{' '}
            {entry.text}
          </li>
        ))}
      </ol>
    </section>
  );
}
