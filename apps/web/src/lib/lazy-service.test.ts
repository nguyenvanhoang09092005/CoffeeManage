import { describe, expect, it, vi } from 'vitest';
import { lazyService } from './lazy-service';
describe('lazy data adapters', () => {
    it('loads once for simultaneous reads and retries an unsuccessful import', async () => {
        const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ list: async () => [1] });
        const client = lazyService<{
            list(): Promise<number[]>;
        }>(load);
        await expect(client.list()).rejects.toThrow('offline');
        expect(await Promise.all([client.list(), client.list()])).toEqual([[1], [1]]);
        expect(load).toHaveBeenCalledTimes(2);
    });
    it('does not subscribe after a screen unmounts while the adapter is loading', async () => {
        let ready!: (v: {
            subscribe(): () => void;
        }) => void;
        const subscribe = vi.fn(() => () => { });
        const client = lazyService(() => new Promise<{
            subscribe(): () => void;
        }>(r => { ready = r; }));
        const release = client.subscribe();
        release();
        ready({ subscribe });
        await Promise.resolve();
        expect(subscribe).not.toHaveBeenCalled();
    });
});
