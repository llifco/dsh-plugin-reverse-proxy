/**
 * Compatibility generation for the DSH BrowserAuth replacement.
 *
 * 只适配 DSH 最新版（runtime/connection 成对精确匹配）。旧版（0.1.x / 0.2.x）
 * 的适配器与客户端工厂已删除：命中不了就是休眠，插件不报错、官方 connection
 * 原样保留。0.2.x 已取消适配，当前唯一 active pair 为 0.3.0-rc.4。
 *
 * 升级 DSH 后插件「静默失效」时，来这里只改 pairs（版本号成对加一行）即可。
 */
export const COMPATIBILITY_PROFILES = [
    {
        id: 'carrier-neutral-v4',
        pairs: [
            { runtime: '0.3.0-rc.4', connection: '0.3.0-rc.4' },
        ],
        hostAdapter: 'carrier-neutral-030',
        clientVariant: 'rc30',
        requiresRecoveryGlobal: true,
        browserAuthSemantics: 'mount-preserving',
        hostProfiles: ['web'],
        status: 'active',
    },
];
/** 唯一 profile id（patch 行按它分区；沿用 v4 便于与既有 patch/客户端工厂对齐）。 */
export const CARRIER_NEUTRAL_V4_PROFILE_ID = 'carrier-neutral-v4';
/** All exact versions represented by profiles, for diagnostics and fixtures. */
export const GATE_VERSIONS = [...new Set(COMPATIBILITY_PROFILES.flatMap((profile) => profile.pairs.flatMap((pair) => [pair.runtime, pair.connection])))];
/** 主版本（首个）——只用于日志与提示文案。 */
export const GATE_VERSION = GATE_VERSIONS[0];
/** Profile ids whose host/client implementations are currently safe to activate. */
export const ACTIVE_COMPATIBILITY_PROFILE_IDS = COMPATIBILITY_PROFILES
    .filter((profile) => profile.status === 'active')
    .map((profile) => profile.id);
/** Resolve a complete runtime/connection pair, including candidate profiles. */
export function resolveCompatibilityProfile(runtimeVersion, connectionVersion) {
    if (typeof runtimeVersion !== 'string' || typeof connectionVersion !== 'string')
        return undefined;
    return COMPATIBILITY_PROFILES.find((profile) => profile.pairs.some((pair) => pair.runtime === runtimeVersion && pair.connection === connectionVersion));
}
/** Resolve only a profile whose implementation is promoted to active AND whose
 *  hostProfiles admit the given host profile（未知宿主形态一律无匹配，fail-closed）。 */
export function resolveActiveCompatibilityProfile(runtimeVersion, connectionVersion, hostProfile) {
    const profile = resolveCompatibilityProfile(runtimeVersion, connectionVersion);
    return profile?.status === 'active' && profile.hostProfiles.includes(hostProfile)
        ? profile
        : undefined;
}
export function isActiveCompatibilityProfileId(value) {
    return typeof value === 'string' && ACTIVE_COMPATIBILITY_PROFILE_IDS.includes(value);
}
/** Small JSON-safe table embedded into the Loader `!!js` expression. */
export const GATE_PROFILE_TABLE = COMPATIBILITY_PROFILES.map(({ id, pairs, hostProfiles }) => ({ id, pairs, hostProfiles }));
