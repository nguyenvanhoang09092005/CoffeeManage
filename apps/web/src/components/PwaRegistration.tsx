import { useRegisterSW } from 'virtual:pwa-register/react';
import { PwaUpdateBanner } from './PwaUpdateBanner';

const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000;

export function PwaRegistration() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      window.setInterval(() => {
        if (!navigator.onLine) return;
        void registration.update();
      }, UPDATE_CHECK_INTERVAL_MS);
    },
  });

  return (
    <PwaUpdateBanner
      needRefresh={needRefresh}
      onUpdate={() => {
        void updateServiceWorker(true);
      }}
      onDismiss={() => setNeedRefresh(false)}
    />
  );
}
