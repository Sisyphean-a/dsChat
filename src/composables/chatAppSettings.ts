import { FONT_SIZE_OPTIONS, THEME_OPTIONS } from '../constants/app'
import {
  buildDefaultProviderSettings,
  DEFAULT_CONFIG_ID,
  getProviderDefinition,
  isAddableProviderId,
} from '../constants/providers'
import {
  normalizeProviderCapabilities,
} from '../constants/providerCapabilities'
import { normalizeThinkingLevel } from '../constants/thinking'
import { findModelProfile, getProviderProfile } from '../constants/providerProfiles'
import { normalizeQuickEntries } from '../constants/quickTasks'
import { normalizeMemorySettings } from '../constants/memory'
import {
  DEFAULT_UTOOLS_SESSION_IDLE_TIMEOUT_MINUTES,
  DEFAULT_UTOOLS_UPLOAD_MODE,
  UTOOLS_SESSION_IDLE_TIMEOUT_OPTIONS,
  UTOOLS_UPLOAD_MODES,
} from '../constants/storage'
import { getHttpsEndpointError } from '../services/endpointValidation'
import type {
  ActiveProviderSettings,
  AddedModelConfig,
  AddableProviderId,
  FontSizeMode,
  ModelConfigOption,
  ProviderId,
  ProviderSettings,
  SettingsForm,
} from '../types/chat'
import {
  canActiveSettingsSearchWeb,
  getToolSettingsError,
  normalizeToolSettings,
} from './chatAppToolSettings'

const OPENAI_MODEL_REPLACEMENTS: Record<string, string> = {
  'gpt-5-search-api': 'gpt-5.5',
}

export function normalizeSettings(currentSettings: SettingsForm): SettingsForm {
  const customModels = normalizeCustomModels(currentSettings.customModels)

  return {
    activeConfigId: normalizeActiveConfigId(currentSettings.activeConfigId, customModels),
    customModels,
    deepseek: normalizeProviderSettings('deepseek', currentSettings.deepseek),
    fontSize: normalizeFontSize(currentSettings.fontSize),
    memory: normalizeMemorySettings(currentSettings.memory),
    quickEntries: normalizeQuickEntries(currentSettings.quickEntries),
    systemPrompt: normalizeSystemPrompt(currentSettings.systemPrompt),
    toolSettings: normalizeToolSettings(currentSettings.toolSettings),
    theme: normalizeTheme(currentSettings.theme),
    utoolsSessionIdleTimeoutMinutes: normalizeUtoolsSessionIdleTimeoutMinutes(
      currentSettings.utoolsSessionIdleTimeoutMinutes,
    ),
    utoolsUploadMode: normalizeUtoolsUploadMode(currentSettings.utoolsUploadMode),
  }
}

export function getSendSettingsError(currentSettings: SettingsForm): string | null {
  const activeSettings = getActiveProviderSettings(currentSettings)

  if (!activeSettings.apiKey.trim()) {
    return `请先在设置面板中填写 ${activeSettings.label} API Key。`
  }

  if (!activeSettings.baseUrl.trim()) {
    return `请先在设置面板中填写 ${activeSettings.label} Base URL。`
  }

  const endpointError = getHttpsEndpointError(activeSettings.baseUrl, `${activeSettings.label} Base URL`)
  if (endpointError) {
    return endpointError
  }

  if (!activeSettings.model.trim()) {
    return `请先在设置面板中选择 ${activeSettings.label} 模型。`
  }

  return getToolSettingsError(activeSettings, currentSettings.toolSettings, currentSettings.deepseek.apiKey)
}

export function canActiveConversationSearchWeb(currentSettings: SettingsForm): boolean {
  const normalizedSettings = normalizeSettings(currentSettings)
  const activeSettings = getActiveProviderSettings(normalizedSettings)

  return canActiveSettingsSearchWeb(activeSettings, normalizedSettings.toolSettings, normalizedSettings.deepseek.apiKey)
}

export function getActiveProviderSettings(settings: SettingsForm): ActiveProviderSettings {
  if (settings.activeConfigId === DEFAULT_CONFIG_ID) {
    return {
      configId: DEFAULT_CONFIG_ID,
      label: getProviderDefinition('deepseek').label,
      provider: 'deepseek',
      ...normalizeProviderSettings('deepseek', settings.deepseek),
    }
  }

  const current = settings.customModels.find((item) => item.id === settings.activeConfigId)
  if (!current) {
    return {
      configId: DEFAULT_CONFIG_ID,
      label: getProviderDefinition('deepseek').label,
      provider: 'deepseek',
      ...normalizeProviderSettings('deepseek', settings.deepseek),
    }
  }

  return {
    configId: current.id,
    label: current.name.trim() || getProviderDefinition(current.provider).label,
    provider: current.provider,
    ...normalizeProviderSettings(current.provider, current),
  }
}

export function getModelConfigOptions(settings: SettingsForm): ModelConfigOption[] {
  const normalizedSettings = normalizeSettings(settings)

  return [
    {
      badge: 'DeepSeek',
      detail: '',
      label: 'DeepSeek',
      shortLabel: 'DeepSeek',
      value: DEFAULT_CONFIG_ID,
    },
    ...normalizedSettings.customModels.map((item) => ({
      badge: getProviderDefinition(item.provider).shortLabel,
      detail: '',
      label: item.name,
      shortLabel: item.name,
      value: item.id,
    })),
  ]
}

export function normalizeModelOptions(
  incomingOptions: ProviderSettings['modelOptions'] | undefined,
  fallbackOptions: string[],
): string[] {
  const source = Array.isArray(incomingOptions) ? incomingOptions : fallbackOptions
  const normalized: string[] = []
  const visited = new Set<string>()

  for (const item of source) {
    const value = item.trim()
    if (!value || visited.has(value)) {
      continue
    }

    visited.add(value)
    normalized.push(value)
  }

  return normalized
}

function modelSupportsTemperature(provider: ProviderId, model: string): boolean {
  return findModelProfile(provider, model)?.supportsTemperature ?? true
}

function normalizeCustomModels(incomingModels: SettingsForm['customModels'] | undefined): AddedModelConfig[] {
  if (!Array.isArray(incomingModels)) {
    return []
  }

  const ids = new Set<string>()
  const normalized: AddedModelConfig[] = []

  for (const item of incomingModels) {
    const next = normalizeCustomModel(item)
    if (ids.has(next.id)) {
      continue
    }

    ids.add(next.id)
    normalized.push(next)
  }

  return normalized
}

function normalizeCustomModel(incomingModel: Partial<AddedModelConfig>): AddedModelConfig {
  const provider = normalizeCustomProvider(incomingModel.provider)

  return {
    id: incomingModel.id?.trim() || `${provider}-${Math.random().toString(36).slice(2, 8)}`,
    name: incomingModel.name?.trim() || getProviderDefinition(provider).label,
    provider,
    ...normalizeProviderSettings(provider, incomingModel),
  }
}

function normalizeProviderSettings(
  provider: ProviderId,
  incomingSettings?: Partial<ProviderSettings>,
): ProviderSettings {
  const defaults = buildDefaultProviderSettings(provider)
  const rawModel = incomingSettings?.model === undefined
    ? defaults.model
    : incomingSettings.model.trim()
  const model = normalizeProviderModel(provider, rawModel, defaults.model)
  const normalizedModelOptions = normalizeProviderModelOptions(
    provider,
    normalizeModelOptions(incomingSettings?.modelOptions, defaults.modelOptions),
  )
  const previous = getProviderProfile(provider).models.filter(item => item.previousPreset)
  // 只更新未定制的旧预设列表，不覆盖用户增删的选项或当前模型。
  const unchanged = previous.length > 0 && previous.length === normalizedModelOptions.length
    && previous.every((item, index) => item.value === normalizedModelOptions[index])
  const modelOptions = provider === DEFAULT_CONFIG_ID
    ? defaults.modelOptions
    : ensureModelOption(unchanged ? defaults.modelOptions : normalizedModelOptions, model)

  const capabilities = normalizeProviderCapabilities(provider, incomingSettings?.capabilities, model)
  return {
    apiKey: incomingSettings?.apiKey?.trim() ?? defaults.apiKey,
    baseUrl: incomingSettings?.baseUrl === undefined
      ? defaults.baseUrl
      : incomingSettings.baseUrl.trim(),
    capabilities,
    model,
    modelOptions,
    reasoningLevel: normalizeThinkingLevel(provider, model, incomingSettings?.reasoningLevel),
    temperature: normalizeTemperature(provider, model, incomingSettings?.temperature),
  }
}

function normalizeProviderModel(provider: ProviderId, model: string, fallback: string): string {
  if (provider !== 'openai') {
    return model
  }

  return OPENAI_MODEL_REPLACEMENTS[model] ?? fallbackIfEmpty(model, fallback)
}

function normalizeProviderModelOptions(provider: ProviderId, options: string[]): string[] {
  if (provider !== 'openai') {
    return options
  }

  const normalized: string[] = []
  const seen = new Set<string>()

  for (const item of options) {
    const replaced = OPENAI_MODEL_REPLACEMENTS[item] ?? item
    if (!replaced || seen.has(replaced)) {
      continue
    }

    seen.add(replaced)
    normalized.push(replaced)
  }

  return normalized
}

function fallbackIfEmpty(model: string, fallback: string): string {
  return model || fallback
}

function ensureModelOption(options: string[], model: string): string[] {
  const value = model.trim()
  if (!value || options.includes(value)) {
    return options
  }

  return [...options, value]
}

function normalizeTemperature(
  provider: ProviderId,
  model: string,
  temperature: number | undefined,
): number {
  const range = getProviderProfile(provider).temperatureRange

  if (typeof temperature !== 'number' || !Number.isFinite(temperature)) {
    return range.defaultValue
  }

  if (!modelSupportsTemperature(provider, model)) {
    return range.defaultValue
  }

  const roundedTemperature = Number(temperature.toFixed(1))
  return Math.min(range.max, Math.max(range.min, roundedTemperature))
}

function normalizeActiveConfigId(
  activeConfigId: string | undefined,
  customModels: AddedModelConfig[],
): string {
  if (activeConfigId === DEFAULT_CONFIG_ID) {
    return DEFAULT_CONFIG_ID
  }

  return customModels.some((item) => item.id === activeConfigId)
    ? String(activeConfigId)
    : DEFAULT_CONFIG_ID
}

function normalizeCustomProvider(provider: string | undefined): AddableProviderId {
  return provider && isAddableProviderId(provider) ? provider : 'custom'
}

function normalizeTheme(theme: SettingsForm['theme']): SettingsForm['theme'] {
  return THEME_OPTIONS.includes(theme) ? theme : THEME_OPTIONS[0]
}

function normalizeFontSize(fontSize: SettingsForm['fontSize']): SettingsForm['fontSize'] {
  return FONT_SIZE_OPTIONS.includes(fontSize) ? fontSize : FONT_SIZE_OPTIONS[0]
}

function normalizeSystemPrompt(systemPrompt: SettingsForm['systemPrompt'] | undefined): string {
  return typeof systemPrompt === 'string' && systemPrompt.trim() ? systemPrompt : ''
}

export function normalizeUtoolsSessionIdleTimeoutMinutes(
  minutes: SettingsForm['utoolsSessionIdleTimeoutMinutes'] | undefined,
  fallback = DEFAULT_UTOOLS_SESSION_IDLE_TIMEOUT_MINUTES,
): SettingsForm['utoolsSessionIdleTimeoutMinutes'] {
  return UTOOLS_SESSION_IDLE_TIMEOUT_OPTIONS.find((option) => option.value === minutes)?.value
    ?? fallback
}

export function normalizeUtoolsUploadMode(
  mode: SettingsForm['utoolsUploadMode'] | undefined,
  fallback = DEFAULT_UTOOLS_UPLOAD_MODE,
): SettingsForm['utoolsUploadMode'] {
  return mode && UTOOLS_UPLOAD_MODES.includes(mode) ? mode : fallback
}

export function isLegacyMultiProviderDocShape(value: unknown): value is {
  activeProvider?: string
  fontSize?: FontSizeMode
  providers?: Record<string, Partial<ProviderSettings>>
  providerThinking?: Partial<Record<ProviderId, boolean>>
  theme?: SettingsForm['theme']
} {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const candidate = value as { activeProvider?: string; providers?: unknown }
  return typeof candidate.activeProvider === 'string'
    && typeof candidate.providers === 'object'
    && candidate.providers !== null
}
