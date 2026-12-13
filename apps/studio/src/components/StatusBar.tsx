import { t } from '../i18n';
import { useSnapshot, useStudio } from '../state/studio-context';

/** Small status chips. Each has text, not only colour. */
export function StatusBar() {
  const { state, memory } = useStudio();
  const snap = useSnapshot();
  const armedMode = state.pack.activation.mode === 'armed';
  return (
    <ul className="status-bar" aria-label={t('status.label')}>
      <li className={snap.camera === 'on' ? 'ok' : ''}>
        {snap.camera === 'on' ? t('status.camera.on') : t('status.camera.off')}
      </li>
      <li className={snap.daemonState === 'connected' ? 'ok' : ''}>
        {snap.daemonState === 'connected' ? t('status.daemon.on') : t('status.daemon.off')}
      </li>
      <li className={!armedMode || snap.armed ? 'ok' : ''}>
        {armedMode ? (snap.armed ? t('status.armed') : t('status.disarmed')) : t('status.always')}
      </li>
      {state.dirty &&
        (memory.remembering ? (
          <li>{t('status.notExported')}</li>
        ) : (
          <li className="warn">{t('status.unsaved')}</li>
        ))}
    </ul>
  );
}
