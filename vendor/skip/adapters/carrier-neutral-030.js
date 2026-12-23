import { bridgeWithPeer } from '../bridge.js';

/**
 * Host implementation for the DSH 0.3.0 connection contract (carrier-neutral-030).
 *
 * 相对 carrier-neutral-021（0.2.1–0.2.2 代际）的官方差异（逐行对照 0.3.0-rc.4
 * packages/client/connection/src/index.ts / apply）：
 * 1. `HostConnectionService(ctx, trustedHosts)` 不再接收 BrowserAuth 第三参；认证
 *    改走新的 `connection.authentication` 服务（`ConnectionAuthentication`）。
 * 2. 官方 apply 自己 `new ConnectionAuthentication(ctx)` 并 **同步** provide
 *    `connection.authentication`（cordis `ctx[fullName]` 立即可见，`ctx.get()` 只认
 *    单段名）；然后 `new HostConnectionService(ctx, trustedHosts)`。
 * 3. service 构造时向 `webserver/authorize` 挂自身监听：trusted host/protocol +
 *    `isTrustedApiRequest` → 拦 403；`auth: 'required'` 的路由由该监听调用
 *    `connection.authentication.authenticate(facts)` 拿 `peer`，webserver 把
 *    `peer` 作为路由 handler 的第 3 个参数（upgrade 是第 4 个）传下来。
 * 4. 官方 apply 注册 `/api` route 时带 `auth: 'required'`，handler 直接消费
 *    `peer`，不再调 `admit()`。本适配器复用 service 自带的判断（browserPeer 的
 *    principal 为 owner），由 trusted provider 恒返回 `connection.browserPeer`。
 * 5. `/connect` 不再归 connection 服务：0.3.0-rc.4 由
 *    `@deepseek-ai/dsh-host-authentication-token` 单独注册 /connect 路由并注入
 *    `connection`，所以本适配器不注册任何 additionalRoutes。
 *
 * 代际 seam 守卫：0.3.0 的 `ConnectionAuthentication` 不存在于旧代际，缺失即
 * fail loud（apply 内 backstop 已在最前，不会静默降级）。
 */
export const HOST_ADAPTER_ID = 'carrier-neutral-030';

export function createCarrierNeutral030Runtime(input) {
    const module = input.module;
    if (typeof module.HostConnectionService !== 'function') {
        throw new Error('dsh-plugin-reverse-proxy: carrier-neutral-030 profile requires the 0.3.0 HostConnectionService');
    }
    if (typeof module.ConnectionAuthentication !== 'function') {
        throw new Error('dsh-plugin-reverse-proxy: carrier-neutral-030 profile requires the 0.3.0 ConnectionAuthentication service');
    }
    if (typeof module.API_PATH !== 'string') {
        throw new Error('dsh-plugin-reverse-proxy: carrier-neutral-030 profile requires API_PATH');
    }
    // ConnectionAuthentication 构造即同步 provide（cordis ReflectService.provide 在
    // 构造时调用，同一 apply fiber 内紧接着的 `ctx['connection.authentication']` 可见）。
    new module.ConnectionAuthentication(input.ctx);
    const authentication = input.ctx['connection.authentication'];
    if (!authentication || typeof authentication.register !== 'function') {
        throw new Error('dsh-plugin-reverse-proxy: carrier-neutral-030 profile requires the connection.authentication service');
    }
    const connection = new module.HostConnectionService(input.ctx, input.trustedHosts);
    if (typeof connection.admit !== 'function') {
        throw new Error('dsh-plugin-reverse-proxy: carrier-neutral-030 profile requires the 0.3.0 admit() connection seam');
    }
    if (typeof connection.createSharedFetchHandler !== 'function') {
        throw new Error('dsh-plugin-reverse-proxy: carrier-neutral-030 profile requires createSharedFetchHandler');
    }
    const fetchHandler = connection.createSharedFetchHandler(module.API_PATH);
    if (typeof fetchHandler.requestBodyMode !== 'function') {
        throw new Error('dsh-plugin-reverse-proxy: carrier-neutral-030 profile requires a requestBodyMode-aware connection handler');
    }
    // 免 Token 内核：trusted-host 请求一律拿 browserPeer（principal kind: owner），
    // 与官方 connection 的 browserPeer 同一对象（createSharedFetchHandler 的 exact
    // fetch route 只放行 owner-principal）。socket 已断/已 abort 时返回 undefined，
    // 与官方 provider 语义一致（HostConnectionService.authorize 监听会按 401/503 拒绝）。
    authentication.register({
        authenticate(request) {
            if (request && request.signal && request.signal.aborted) return undefined;
            if (request && request.socket && request.socket.destroyed) return undefined;
            return connection.browserPeer;
        },
    });
    const waterfall = input.ctx.waterfall;
    if (typeof waterfall !== 'function') {
        throw new Error('dsh-plugin-reverse-proxy: carrier-neutral-030 profile requires a waterfall-capable carrier context');
    }
    // 0.3.0 keeps the owner-based register() shape: the physical route mounts on
    // `owner.webServer`, while rpc.handle() readings often come from sibling
    // plugin contexts without webServer. Bind only this replacement instance's
    // registrations to the adapter's webServer-owning context (same 405 fix as 021).
    const service = connection;
    const originalRegister = service.register;
    if (typeof originalRegister !== 'function') {
        throw new Error('dsh-plugin-reverse-proxy: carrier-neutral-030 connection lacks its RPC register seam');
    }
    service.register = function registerWithCarrier(_owner, channel, handler) {
        return originalRegister.call(this, input.ctx, channel, handler);
    };
    // 0.3.0 官方 apply 的 /api route：auth: 'required'，webserver 先经
    // webserver/authorize 拿到 peer，再作为第 3 个 handler 参数传入。
    const route = {
        kind: 'prefix',
        path: module.API_PATH,
        auth: 'required',
        handler: async (req, res, peer) => {
            if (peer === undefined || res.destroyed)
                return;
            await waterfall.call(input.ctx, 'connection/request', req, res, () => bridgeWithPeer(req, res, fetchHandler, peer, input.maxRequestBodyBytes));
        },
    };
    return { connection, route, additionalRoutes: [], fetchHandler, adapterId: HOST_ADAPTER_ID };
}
