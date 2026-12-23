import { ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { buildDefaultSettings, createAddedModelDraft } from '../constants/providers'
import type { SettingsEdit } from '../types/settingsPanel'
import { createChatAppSettingsActions } from './chatAppSettingsActions'

describe('chatAppSettingsActions', () => {
  it('新增服务商保存后仍为空，首次启用的模型成为默认，后续启用不替换', async () => {
    const settings = ref(buildDefaultSettings())
    const actions = createChatAppSettingsActions({
      applyAppearance: vi.fn(), isSavingSettings: ref(false), isSettingsOpen: ref(true),
      isSidebarCollapsed: ref(false), lastError: ref(null), saveSettings: vi.fn(),
      settings, settingsSaveError: ref(null),
    })
    actions.applySettingsEdit({ domain: 'provider', action: 'addModel', provider: 'openai' })
    await actions.saveSettingsAction()
    const [draft] = settings.value.customModels
    expect(draft).toMatchObject({ model: '', modelOptions: [] })
    for (const option of ['proxy/a', 'proxy/b']) {
      actions.applySettingsEdit({ domain: 'provider', action: 'addModelOption', id: draft!.id, option })
    }
    await actions.saveSettingsAction()
    expect(settings.value.customModels[0]).toMatchObject({ model: 'proxy/a', modelOptions: ['proxy/a', 'proxy/b'] })
  })

  it('保存发现的模型时保留原始 ID，图片默认可用但遵循纯文本档案', async () => {
    const settings = ref(buildDefaultSettings())
    const actions = createChatAppSettingsActions({
      applyAppearance: vi.fn(), isSavingSettings: ref(false), isSettingsOpen: ref(true),
      isSidebarCollapsed: ref(false), lastError: ref(null), saveSettings: vi.fn(),
      settings, settingsSaveError: ref(null),
    })
    const id = 'deepseek'
    const model = 'Vendor/Custom-A'
    const initial = settings.value.deepseek.model
    actions.applySettingsEdit({ domain: 'provider', action: 'addModelOption', id, option: model })
    await actions.saveSettingsAction()
    expect(settings.value.deepseek.modelOptions).toContain(model)
    expect(settings.value.deepseek.model).toBe(initial)
    expect(settings.value.deepseek.capabilities.imageInput).toBe(false)
    actions.applySettingsEdit({ domain: 'provider', action: 'updateDeepseekField', field: 'model', value: model })
    await actions.saveSettingsAction()
    expect(settings.value.deepseek.capabilities.imageInput).toBe(true)
  })

  it('switches search providers in both directions and allows disabling both', () => {
    const settings = ref(buildDefaultSettings())
    const actions = createChatAppSettingsActions({
      applyAppearance: vi.fn(), isSavingSettings: ref(false), isSettingsOpen: ref(true),
      isSidebarCollapsed: ref(false), lastError: ref(null), saveSettings: vi.fn(),
      settings, settingsSaveError: ref(null),
    })
    function toggle(tool: 'tavilySearch' | 'deepseekWeb', enabled: boolean) {
      actions.applySettingsEdit({ domain: 'tools', action: 'toggleBuiltin', tool, enabled })
      const builtin = settings.value.toolSettings.builtinTools
      return [builtin.deepseekWeb?.enabled, builtin.tavilySearch.enabled]
    }
    expect(toggle('tavilySearch', true)).toEqual([false, true])
    expect(toggle('deepseekWeb', true)).toEqual([true, false])
    expect(toggle('deepseekWeb', false)).toEqual([false, false])
  })

  it('updates the system prompt before settings are saved', () => {
    const settings = ref(buildDefaultSettings())
    const actions = createChatAppSettingsActions({
      applyAppearance: vi.fn(),
      isSavingSettings: ref(false),
      isSettingsOpen: ref(false),
      isSidebarCollapsed: ref(false),
      lastError: ref<string | null>(null),
      saveSettings: vi.fn(),
      settings,
      settingsSaveError: ref<string | null>(null),
    })

    actions.applySettingsEdit({
      domain: 'conversation',
      field: 'systemPrompt',
      value: '言简意赅，避免大段回复',
    } as SettingsEdit)

    expect(settings.value.systemPrompt).toBe('言简意赅，避免大段回复')
  })

  it('updates the active configuration reasoning level without changing other configurations', () => {
    const currentSettings = buildDefaultSettings()
    const openai = createAddedModelDraft('openai', [])
    currentSettings.activeConfigId = openai.id
    currentSettings.customModels = [openai]
    const settings = ref(currentSettings)
    const actions = createChatAppSettingsActions({
      applyAppearance: vi.fn(),
      isSavingSettings: ref(false),
      isSettingsOpen: ref(false),
      isSidebarCollapsed: ref(false),
      lastError: ref<string | null>(null),
      saveSettings: vi.fn(),
      settings,
      settingsSaveError: ref<string | null>(null),
    })

    actions.updateActiveThinkingLevel('max')

    expect(settings.value.customModels[0]?.reasoningLevel).toBe('max')
    expect(settings.value.deepseek.reasoningLevel).toBe('auto')
  })

  it('closes protocol-dependent capabilities when the protocol changes', () => {
    const settings = ref(buildDefaultSettings())
    const openai = createAddedModelDraft('openai', [])
    settings.value = {
      ...settings.value,
      activeConfigId: openai.id,
      customModels: [openai],
    }
    const actions = createChatAppSettingsActions({
      applyAppearance: vi.fn(),
      isSavingSettings: ref(false),
      isSettingsOpen: ref(false),
      isSidebarCollapsed: ref(false),
      lastError: ref<string | null>(null),
      saveSettings: vi.fn(),
      settings,
      settingsSaveError: ref<string | null>(null),
    })

    actions.applySettingsEdit({
      domain: 'provider',
      action: 'updateCustomModelCapability',
      id: openai.id,
      field: 'protocol',
      value: 'chat_completions',
    })

    expect(settings.value.customModels[0]?.capabilities).toMatchObject({
      nativeWebSearch: false,
      protocol: 'chat_completions',
      toolCalling: true,
    })

    actions.applySettingsEdit({
      domain: 'provider',
      action: 'updateCustomModelCapability',
      id: openai.id,
      field: 'protocol',
      value: 'responses',
    })

    expect(settings.value.customModels[0]?.capabilities).toMatchObject({
      protocol: 'responses',
      toolCalling: false,
    })
  })

  it('keeps settings open and exposes a save error when persistence fails', async () => {
    const isSavingSettings = ref(false)
    const isSettingsOpen = ref(false)
    const lastError = ref<string | null>(null)
    const settingsSaveError = ref<string | null>(null)
    const actions = createChatAppSettingsActions({
      applyAppearance: vi.fn(),
      isSavingSettings,
      isSettingsOpen,
      isSidebarCollapsed: ref(false),
      lastError,
      saveSettings: vi.fn(async () => {
        throw new Error('存储空间不足')
      }),
      settings: ref(buildDefaultSettings()),
      settingsSaveError,
    })

    actions.openSettings()
    await actions.saveSettingsAction()

    expect(isSettingsOpen.value).toBe(true)
    expect(isSavingSettings.value).toBe(false)
    expect(lastError.value).toBe('存储空间不足')
    expect(settingsSaveError.value).toBe('存储空间不足')
  })
})
