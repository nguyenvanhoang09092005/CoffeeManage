/** Load data adapters only when a screen first uses them; subscriptions retain synchronous cleanup. */
export function lazyService<T extends object>(load: () => Promise<T>): T {
    let promise: Promise<T> | undefined;
    const service = () => promise ??= load().catch(error => { promise = undefined; throw error; });
    return new Proxy({} as T, { get(_target, property) {
            if (property === 'then')
                return undefined;
            if (String(property).startsWith('subscribe'))
                return (...args: unknown[]) => {
                    let closed = false;
                    let release: (() => void) | undefined;
                    void service().then(client => { if (closed)
                        return; const fn = Reflect.get(client, property); if (typeof fn !== 'function')
                        return; release = Reflect.apply(fn, client, args) as () => void; }).catch(() => undefined);
                    return () => { closed = true; release?.(); };
                };
            return async (...args: unknown[]) => { const client = await service(); const fn = Reflect.get(client, property); if (typeof fn !== 'function')
                throw new Error('Dịch vụ chưa hỗ trợ thao tác này.'); return Reflect.apply(fn, client, args); };
        } });
}
