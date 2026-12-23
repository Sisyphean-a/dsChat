import type { ProviderId, ProviderSettings, ThinkingLevel } from '../types/chat'
import { findModelProfile, type ThinkingRequestStyle } from './providerProfiles'

export interface ThinkingOption {
  label: string
  value: ThinkingLevel
}

type ThinkingSettings = Pick<ProviderSettings, 'capabilities' | 'model'>

const OFF: ThinkingOption = { label: '关闭', value: 'off' }
const LOW: ThinkingOption = { label: '低', value: 'low' }
const MEDIUM: ThinkingOption = { label: '标准', value: 'medium' }
const HIGH: ThinkingOption = { label: '高', value: 'high' }
const MAX: ThinkingOption = { label: '极高', value: 'max' }

const LEVEL_OPTIONS: Record<ThinkingLevel, ThinkingOption> = {
  auto: { label: '自动', value: 'auto' },
  high: HIGH,
  low: LOW,
  max: MAX,
  medium: MEDIUM,
  off: OFF,
}

/** Rule: 同一等级在不同供应商的界面说法不同，例如 Kimi 的启用与 MiniMax 的自适应。 */
const LEVEL_LABEL_OVERRIDES: Partial<Record<ThinkingRequestStyle, Partial<Record<ThinkingLevel, ThinkingOption>>>> = {
  'thinking-toggle': { high: { label: '启用', value: 'high' } },
  'minimax-adaptive': { high: { label: '自适应', value: 'high' } },
}

/**
 * Rule: 选项和请求参数必须从同一份供应商/模型档案生成，避免界面暴露无法实际发送的等级。
 */
export function getThinkingOptions(provider: ProviderId, settings: ThinkingSettings): ThinkingOption[] {
  if (!settings.model.trim()) return []
  const profile = findModelProfile(provider, settings.model)
  const thinking = profile?.thinking
  // OpenAI 的旧档案可能只记录图片与温度，缺少推理信息不等于固定思考。
  if (profile && !thinking && (provider === 'kimi' || provider === 'minimax')) return []
  if (!thinking || (provider === 'openai' && settings.capabilities.protocol === 'chat_completions')) {
    return [LEVEL_OPTIONS.auto, LOW, MEDIUM, HIGH]
  }
  const overrides = LEVEL_LABEL_OVERRIDES[thinking.request]
  return [LEVEL_OPTIONS.auto, ...thinking.levels.map((level) => overrides?.[level] ?? LEVEL_OPTIONS[level])]
}

export function normalizeThinkingLevel(
  provider: ProviderId,
  model: string,
  value: unknown,
  capabilities?: ProviderSettings['capabilities'],
): ThinkingLevel {
  const fallback = 'auto'
  if (!isThinkingLevel(value)) {
    return fallback
  }

  if (!model) return value
  if (capabilities) return getThinkingOptions(provider, { model, capabilities }).some(option => option.value === value) ? value : fallback
  const supported = findModelProfile(provider, model)?.thinking?.levels ?? ['low', 'medium', 'high']
  return value === 'auto' || supported.includes(value) ? value : fallback
}

export function createThinkingPayloadForChatCompletions(
  provider: ProviderId,
  settings: ThinkingSettings,
  level: ThinkingLevel,
): Record<string, unknown> {
  if (level === 'auto' || !getThinkingOptions(provider, settings).some((option) => option.value === level)) {
    return {}
  }

  const request = findModelProfile(provider, settings.model)?.thinking?.request
  if (request === 'deepseek-effort') {
    return level === 'off'
      ? { thinking: { type: 'disabled' } }
      : {
          reasoning_effort: level === 'max' ? 'max' : 'high',
          thinking: { type: 'enabled' },
        }
  }

  if (!request || request === 'openai-effort' || request === 'reasoning-effort') {
    return { reasoning_effort: level }
  }

  if (request === 'thinking-toggle') {
    return { thinking: { type: level === 'off' ? 'disabled' : 'enabled' } }
  }

  if (request === 'minimax-adaptive') {
    return level === 'off'
      ? { thinking: { type: 'disabled' } }
      : {
          reasoning_split: true,
          thinking: { type: 'adaptive' },
        }
  }

  return {}
}

export function createThinkingPayloadForResponses(
  provider: ProviderId,
  settings: ThinkingSettings,
  level: ThinkingLevel,
): Record<string, unknown> {
  if (level === 'auto' || !getThinkingOptions(provider, settings).some((option) => option.value === level)) {
    return {}
  }

  const thinking = findModelProfile(provider, settings.model)?.thinking
  return {
    reasoning: {
      effort: level === 'off' ? 'none' : level === 'max' ? (thinking?.maxEffort ?? 'max') : level,
    },
  }
}

function isThinkingLevel(value: unknown): value is ThinkingLevel {
  return value === 'auto' || value === 'off'
    || value === 'low'
    || value === 'medium'
    || value === 'high'
    || value === 'max'
}
