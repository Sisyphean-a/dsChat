import type { ActiveProviderSettings, ReplySource, SettingsForm } from '../types/chat'
import { getActiveProviderSettings, getModelConfigOptions } from './chatAppSettings'

export interface ModelChoice {
  configId: string
  model: string
}

export function modelGroups(settings: SettingsForm) {
  return getModelConfigOptions(settings).map(({ label, value: configId }) => {
    const { model, modelOptions } = getActiveProviderSettings({ ...settings, activeConfigId: configId })
    return { label, configId, models: [...new Set([...modelOptions, model].filter(Boolean))] }
  })
}

export function withModel(settings: SettingsForm, { configId, model }: ModelChoice): SettingsForm {
  return {
    ...settings,
    activeConfigId: configId,
    deepseek: configId === 'deepseek' ? { ...settings.deepseek, model } : settings.deepseek,
    customModels: settings.customModels.map(item => item.id === configId ? { ...item, model } : item),
  }
}

export function replySource(settings: ActiveProviderSettings): ReplySource {
  const { configId, provider, model, label, capabilities, baseUrl } = settings
  return { configId, provider, model, label, protocol: capabilities.protocol, origin: new URL(baseUrl).origin }
}

export function sameDestination(a: ReplySource, b: ReplySource): boolean {
  return a.configId === b.configId && a.provider === b.provider && a.origin === b.origin
}
