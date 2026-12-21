import { useEffect } from 'react';
export function useWakeLock() {
    useEffect(() => {
        let active = true;
        let sentinel: WakeLockSentinel | undefined;
        async function acquire() { if (!active || document.visibilityState !== 'visible' || !('wakeLock' in navigator))
            return; try {
            const lock = await navigator.wakeLock.request('screen');
            if (active)
                sentinel = lock;
            else
                await lock.release();
        }
        catch { /* permission/battery support is optional */ } }
        const visible = () => { if (document.visibilityState === 'visible')
            void acquire(); };
        void acquire();
        document.addEventListener('visibilitychange', visible);
        return () => { active = false; document.removeEventListener('visibilitychange', visible); void sentinel?.release(); };
    }, []);
}
