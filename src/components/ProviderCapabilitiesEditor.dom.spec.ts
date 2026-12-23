import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { getDefaultProviderCapabilities } from '../constants/providerCapabilities'
import ProviderCapabilitiesEditor from './ProviderCapabilitiesEditor.vue'
import type { ProviderSettings } from '../types/chat'

describe('ProviderCapabilitiesEditor', () => {
  it('emits only the protocol edit when switching to Chat Completions', async () => {
    const wrapper = mount(ProviderCapabilitiesEditor, {
      props: {
        provider: 'openai',
        settings: createProviderSettings(),
      },
    })

    await wrapper.get('button[aria-pressed="false"]').trigger('click')

    expect(wrapper.emitted('updateCapability')).toEqual([['protocol', 'chat_completions']])
  })

  it('hides the fixed DeepSeek protocol', () => {
    const wrapper = mount(ProviderCapabilitiesEditor, {
      props: {
        provider: 'deepseek',
        settings: createProviderSettings({
          capabilities: getDefaultProviderCapabilities('deepseek'),
          model: 'deepseek-v4-pro',
        }),
      },
    })

    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('协议')
  })
})

function createProviderSettings(overrides: Partial<ProviderSettings> = {}): ProviderSettings {
  return {
    apiKey: 'sk-test',
    baseUrl: 'https://proxy.example.com/v1',
    capabilities: getDefaultProviderCapabilities('openai'),
    model: 'gpt-5.4',
    modelOptions: ['gpt-5.4'],
    reasoningLevel: 'medium',
    temperature: 1,
    ...overrides,
  }
}
