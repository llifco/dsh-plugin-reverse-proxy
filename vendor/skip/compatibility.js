/**
 * Compatibility generation for the DSH BrowserAuth replacement.
 *
 * 只适配 DSH 最新版（runtime/connection 成对精确匹配）。旧版（0.1.2 / 0.1.5 /
 * 0.1.7–0.2.0 / 0.2.1–0.2.2 早期 rc）的适配器与客户端工厂已删除：命中不了就是
 * 休眠，插件不报错、官方 connection 原样保留。
 *
 * 升级 DSH 后插件「静默失效」时，来这里只改 pairs（版本号成对加一行）即可。
 */
export const COMPATIBILITY_PROFILES = [
    {
        id: 'carrier-neutral-v4',
        pairs: [
            { runtime: '0.2.2-rc.3', connection: '0.2.2-rc.3' },
            { runtime: '0.2.2-rc.4', connection: '0.2.2-rc.4' },
            { runtime: '0.2.2-rc.5', connection: '0.2.2-rc.5' },
        ],
        hostAdapter: 'carrier-neutral-021',
        clientVariant: 'rc21',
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
