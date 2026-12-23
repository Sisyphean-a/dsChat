import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { buildDefaultSettings, createAddedModelDraft } from '../constants/providers'
import SettingsProvidersSection from './SettingsProvidersSection.vue'

describe('SettingsProvidersSection', () => {
  it('用协议按钮直接切换，不再显示能力开关', async () => {
    const settings = buildDefaultSettings()
    const openai = createAddedModelDraft('openai', [])
    openai.model = 'gpt-5.4'
    settings.customModels = [openai]
    const wrapper = mount(SettingsProvidersSection, { props: { saving: false, settings } })
    const card = wrapper.findAll('.provider-card')[1]!
    expect(card.find('input[type="checkbox"]').exists()).toBe(false)
    const protocols = card.get('[aria-label="接口协议"]')
    expect(protocols.get('[aria-pressed="true"]').text()).toBe('Responses API')
    await protocols.get('[aria-pressed="false"]').trigger('click')
    expect(wrapper.emitted('edit')).toEqual([[{
      domain: 'provider', action: 'updateCustomModelCapability', id: openai.id, field: 'protocol', value: 'chat_completions',
    }]])
  })

  it('renders delete confirmation as an alert dialog overlay instead of an inline card', async () => {
    const settings = buildDefaultSettings()
    settings.customModels = [createAddedModelDraft('openai', [])]

    const wrapper = mount(SettingsProvidersSection, {
      props: {
        saving: false,
        settings,
      },
    })

    await wrapper.get('.danger-text').trigger('click')

    const dialog = wrapper.get('[role="alertdialog"]')

    expect(wrapper.find('.settings-grid [role="alertdialog"]').exists()).toBe(false)
    expect(dialog.text()).toContain('确认删除')
  })

  it('lets every provider API key be revealed independently', async () => {
    const settings = buildDefaultSettings()
    settings.deepseek.apiKey = 'deepseek-key'
    const customModel = createAddedModelDraft('openai', [])
    customModel.apiKey = 'openai-key'
    settings.customModels = [customModel]

    const wrapper = mount(SettingsProvidersSection, {
      props: {
        saving: false,
        settings,
      },
    })
    const visibilityButtons = wrapper.findAll('.api-key-visibility')

    expect(visibilityButtons).toHaveLength(2)
    await visibilityButtons[1]?.trigger('click')

    const apiKeyInputs = wrapper.findAll('.api-key-control input')
    expect(apiKeyInputs[0]?.attributes('type')).toBe('password')
    expect(apiKeyInputs[1]?.attributes('type')).toBe('text')
  })
})
