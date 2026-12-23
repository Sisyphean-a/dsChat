import type { ProviderId, ProviderProtocol, ThinkingLevel } from '../types/chat'

/** Rule: 思考参数按模型所属供应商 API 形态生成，request 决定请求 payload 形状。 */
export type ThinkingRequestStyle =
  | 'deepseek-effort'
  | 'reasoning-effort'
  | 'thinking-toggle'
  | 'minimax-adaptive'
  | 'openai-effort'

export interface ModelThinkingProfile {
  levels: ThinkingLevel[]
  request: ThinkingRequestStyle
  /** OpenAI 极高等级的供应商写法，默认 max。 */
  maxEffort?: 'max' | 'xhigh'
}

export interface ProviderModelProfile {
  /** 按前缀匹配同族模型 ID；精确匹配优先。 */
  prefixMatch?: boolean
  supportsImageInput: boolean
  supportsTemperature: boolean
  thinking?: ModelThinkingProfile
  value: string
}

export interface ProviderTemperatureRange {
  defaultValue: number
  max: number
  min: number
}

export interface ProviderCapabilityDefaults {
  imageInput: boolean
  protocol: ProviderProtocol
}

export interface ProviderProfile {
  aliases: Record<string, string>
  capabilities: ProviderCapabilityDefaults
  models: ProviderModelProfile[]
  protocols: ProviderProtocol[]
  temperatureRange: ProviderTemperatureRange
}

const STANDARD_TEMPERATURE: ProviderTemperatureRange = { defaultValue: 1, max: 2, min: 0 }
const MINIMAX_TEMPERATURE: ProviderTemperatureRange = { defaultValue: 1, max: 1, min: 0.1 }

const OPENAI_REASONING_LEVELS: ThinkingLevel[] = ['off', 'low', 'medium', 'high', 'max']

// Rule: 模型 ID 解析忽略大小写；旧 ID 先按 aliases 归一到当前模型。
const PROVIDER_PROFILES: Record<ProviderId, ProviderProfile> = {
  custom: {
    aliases: {},
    capabilities: {
      imageInput: true,
      protocol: 'chat_completions',
    },
    models: [],
    protocols: ['chat_completions', 'responses'],
    temperatureRange: STANDARD_TEMPERATURE,
  },
  deepseek: {
    aliases: {
      'deepseek-v4-flash': 'deepseek-flash',
      'deepseek-v4-flash-vision-exp': 'deepseek-flash',
    },
    capabilities: {
      imageInput: false,
      protocol: 'chat_completions',
    },
    models: [
      {
        supportsImageInput: false,
        supportsTemperature: true,
        thinking: {
          levels: ['off', 'high', 'max'],
          request: 'deepseek-effort',
        },
        value: 'deepseek-v4-pro',
      },
      {
        supportsImageInput: true,
        supportsTemperature: true,
        thinking: {
          levels: ['off', 'high', 'max'],
          request: 'deepseek-effort',
        },
        value: 'deepseek-flash',
      },
    ],
    protocols: ['chat_completions'],
    temperatureRange: STANDARD_TEMPERATURE,
  },
  kimi: {
    aliases: {},
    capabilities: {
      imageInput: true,
      protocol: 'chat_completions',
    },
    models: [
      {
        prefixMatch: true,
        supportsImageInput: true,
        supportsTemperature: true,
        thinking: {
          levels: ['low', 'high', 'max'],
          request: 'reasoning-effort',
        },
        value: 'kimi-k3',
      },
      { supportsImageInput: false, supportsTemperature: true, value: 'kimi-k2.7-code' },
      { supportsImageInput: false, supportsTemperature: true, value: 'kimi-k2.7-code-highspeed' },
      {
        prefixMatch: true,
        supportsImageInput: true,
        supportsTemperature: true,
        thinking: {
          levels: ['off', 'high'],
          request: 'thinking-toggle',
        },
        value: 'kimi-k2.6',
      },
    ],
    protocols: ['chat_completions'],
    temperatureRange: STANDARD_TEMPERATURE,
  },
  minimax: {
    aliases: {},
    capabilities: {
      imageInput: false,
      protocol: 'chat_completions',
    },
    models: [
      {
        supportsImageInput: true,
        supportsTemperature: true,
        thinking: {
          levels: ['off', 'high'],
          request: 'minimax-adaptive',
        },
        value: 'MiniMax-M3',
      },
      ...['MiniMax-M4', 'MiniMax-M3.1-Flash'].map((value): ProviderModelProfile => ({
        value,
        supportsImageInput: true,
        supportsTemperature: false,
        thinking: { levels: ['low', 'medium', 'high', 'max'], request: 'reasoning-effort' },
      })),
      ...['MiniMax-M2.7', 'MiniMax-M2.7-highspeed', 'MiniMax-M2.5', 'MiniMax-M2.5-highspeed']
        .map(value => ({ value, supportsImageInput: false, supportsTemperature: true })),
    ],
    protocols: ['chat_completions'],
    temperatureRange: MINIMAX_TEMPERATURE,
  },
  openai: {
    aliases: {},
    capabilities: {
      imageInput: true,
      protocol: 'responses',
    },
    models: [
      {
        supportsImageInput: true,
        supportsTemperature: true,
        thinking: { levels: OPENAI_REASONING_LEVELS, request: 'openai-effort' },
        value: 'gpt-6-astra',
      },
      ...['gpt-6.1-sol', 'gpt-6.1-terra', 'gpt-6-luna'].map((value): ProviderModelProfile => ({
        value,
        supportsImageInput: true,
        supportsTemperature: false,
        thinking: { levels: ['low', 'medium', 'high', 'max'], request: 'openai-effort' },
      })),
      ...['gpt-5.6-sol', 'gpt-5.6', 'gpt-5.6-terra', 'gpt-5.6-luna'].map((value): ProviderModelProfile => ({
        value,
        supportsImageInput: true,
        supportsTemperature: true,
        thinking: { levels: OPENAI_REASONING_LEVELS, request: 'openai-effort' },
      })),
      { supportsImageInput: true, supportsTemperature: true, value: 'gpt-5.5' },
      {
        supportsImageInput: true,
        supportsTemperature: true,
        thinking: {
          levels: OPENAI_REASONING_LEVELS,
          maxEffort: 'xhigh',
          request: 'openai-effort',
        },
        value: 'gpt-5.4',
      },
      { supportsImageInput: true, supportsTemperature: true, value: 'gpt-5.4-mini' },
      { supportsImageInput: true, supportsTemperature: true, value: 'gpt-5.4-nano' },
      { supportsImageInput: true, supportsTemperature: true, value: 'gpt-5' },
      { supportsImageInput: true, supportsTemperature: true, value: 'gpt-5-mini' },
      { supportsImageInput: true, supportsTemperature: true, value: 'gpt-5-nano' },
    ],
    protocols: ['chat_completions', 'responses'],
    temperatureRange: STANDARD_TEMPERATURE,
  },
}

export function getProviderProfile(provider: ProviderId): ProviderProfile {
  return PROVIDER_PROFILES[provider]
}

/** Flow: 去空格与大小写 → 别名归一 → 精确匹配 → 前缀族匹配。 */
export function findModelProfile(
  provider: ProviderId,
  model: string,
): ProviderModelProfile | undefined {
  const key = normalizeModelKey(model)
  if (!key) {
    return undefined
  }

  const profile = PROVIDER_PROFILES[provider]
  const canonical = Object.hasOwn(profile.aliases, key) ? profile.aliases[key]! : key
  const exact = profile.models.find((item) => normalizeModelKey(item.value) === canonical)
  if (exact) {
    return exact
  }

  return profile.models.find((item) => item.prefixMatch && canonical.startsWith(normalizeModelKey(item.value)))
}

// 目录只提供 ID；未收录的非空模型默认允许图片，纯文本档案优先。
export function modelAllowsImageInput(provider: ProviderId, model: string): boolean {
  if (!model.trim()) return getProviderProfile(provider).capabilities.imageInput
  return findModelProfile(provider, model)?.supportsImageInput ?? true
}

function normalizeModelKey(model: string): string {
  return model.trim().toLowerCase()
}
