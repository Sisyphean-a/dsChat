import { getThinkingOptions } from './thinking'
import { findModelProfile, getProviderProfile, modelAllowsImageInput } from './providerProfiles'
import type {
  ActiveProviderSettings,
  ProviderCapabilities,
  ProviderId,
  ProviderSettings,
  ThinkingLevel,
} from '../types/chat'

const PROVIDER_IMAGE_INPUT_ERRORS: Partial<Record<ProviderId, string>> = {
  deepseek: 'DeepSeek 当前模型不支持图片输入，请切换到 deepseek-flash 或其他支持图片的模型后再发送。',
  minimax: 'MiniMax 当前模型不支持图片输入，请切换到 MiniMax-M3 或其他支持图片的模型后再发送。',
}

export function getSupportedProviderProtocols(provider: ProviderId): ProviderCapabilities['protocol'][] {
  return [...getProviderProfile(provider).protocols]
}

export function getDefaultProviderCapabilities(provider: ProviderId, model = ''): ProviderCapabilities {
  const profile = getProviderProfile(provider)
  return {
    imageInput: modelAllowsImageInput(provider, model),
    nativeWebSearch: false,
    protocol: profile.capabilities.protocol,
    reasoning: true,
    toolCalling: profile.capabilities.protocol === 'chat_completions',
  }
}

export function normalizeProviderCapabilities(
  provider: ProviderId,
  capabilities: Partial<ProviderCapabilities> | undefined,
  model = '',
): ProviderCapabilities {
  const profile = getProviderProfile(provider)
  const defaults = getDefaultProviderCapabilities(provider, model)
  const protocol = capabilities?.protocol && profile.protocols.includes(capabilities.protocol)
    ? capabilities.protocol : defaults.protocol
  return { ...defaults, protocol, toolCalling: protocol === 'chat_completions' }
}

export function resolveProviderProtocol(settings: ProviderSettings): ProviderCapabilities['protocol'] {
  return settings.capabilities.protocol
}

export function providerSupportsImageInput(settings: ActiveProviderSettings): boolean {
  if (!settings.capabilities.imageInput) {
    return false
  }

  return modelAllowsImageInput(settings.provider, settings.model)
}

export function createImageInputUnsupportedMessage(provider: ProviderId, label: string): string {
  const preset = PROVIDER_IMAGE_INPUT_ERRORS[provider]
  if (preset) {
    return preset
  }

  return `${label} 当前模型不支持图片输入。请切换支持图片的供应商后再发送。`
}

export function shouldIncludeProviderRequestTemperature(
  provider: ProviderId,
  settings: ProviderSettings,
  thinkingLevel: ThinkingLevel,
): boolean {
  if (!modelSupportsTemperature(provider, settings.model)) {
    return false
  }

  if (thinkingLevel === 'auto' && !findModelProfile(provider, settings.model)) return false
  if (provider !== 'deepseek') {
    return true
  }

  return !getThinkingOptions(provider, settings).some((option) => option.value === thinkingLevel)
    || thinkingLevel === 'off'
}

export function resolveProviderRequestTemperature(
  provider: ProviderId,
  configuredTemperature: number,
  thinkingLevel: ThinkingLevel,
): number {
  if (provider !== 'kimi') {
    return configuredTemperature
  }

  return thinkingLevel === 'off' ? 0.6 : 1.0
}

export function providerSupportsToolCalling(settings: ProviderSettings): boolean {
  return settings.capabilities.protocol === 'chat_completions'
    && settings.capabilities.toolCalling
}

export function providerSupportsNativeWebSearch(settings: ActiveProviderSettings): boolean {
  return settings.capabilities.protocol === 'responses' && settings.capabilities.nativeWebSearch
}

function modelSupportsTemperature(provider: ProviderId, model: string): boolean {
  return findModelProfile(provider, model)?.supportsTemperature ?? true
}
