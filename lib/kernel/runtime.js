/** 从实际加载的 ACP 包读取运行时版本；不使用构建机或用户设置中的版本。 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let runtimeVersion;
try {
  runtimeVersion = require('@deepseek-ai/dsh-acp/package.json').version;
} catch {
  // Keeps pure helpers importable in tests/source checkouts without installed peers.
}
export const ACP_RUNTIME_VERSION = runtimeVersion;

/** 此接入点随内核接口一起验收，目标版本以包声明为准。 */
export const ACP_TARGET_VERSION = require('../../package.json').peerDependencies['@deepseek-ai/dsh-acp'];

/**
 * 逐个验收过能力开关的 ACP 内核版本。
 * 升级内核时必须在此追加并实测，不要依赖 ACP_TARGET_VERSION 的字符串相等：
 * 它来自 peerDependencies，改成范围后永远不可能与运行时版本相等。
 */
export const ACP_VERIFIED_VERSIONS = ['0.2.2-rc.5', '0.3.0-rc.2'];

/** 能力开关只看是否落在已验收列表。 */
export function isVerifiedRuntime(version) {
  return ACP_VERIFIED_VERSIONS.includes(version);
}
