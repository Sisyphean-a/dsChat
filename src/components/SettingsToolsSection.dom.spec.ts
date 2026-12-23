import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { buildDefaultSettings } from '../constants/providers'
import SettingsToolsSection from './SettingsToolsSection.vue'

describe('SettingsToolsSection', () => {
  it('默认收起配置，展开图片识别后可获取和查看密钥', async () => {
    const wrapper = mount(SettingsToolsSection, { props: { settings: buildDefaultSettings() } })
    expect(wrapper.find('.api-key-visibility').exists()).toBe(false)
    const config = wrapper.get('button[aria-label="配置通义千问 · 图片识别"]')
    await config.trigger('click')
    expect(config.attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('a').attributes('href')).toBe('https://help.aliyun.com/zh/model-studio/get-api-key')
    expect(wrapper.text()).toContain('compatible-mode/v1')
    await wrapper.get('.api-key-visibility').trigger('click')
    expect(wrapper.get('input[placeholder="DashScope API Key"]').attributes('type')).toBe('text')
    await config.trigger('click')
    expect(wrapper.find('.api-key-visibility').exists()).toBe(false)
    expect(wrapper.emitted('edit')).toBeUndefined()
  })

  it('可在启用前填写 Tavily 密钥，展开不会切换搜索服务', async () => {
    const wrapper = mount(SettingsToolsSection, { props: { settings: buildDefaultSettings() } })
    await wrapper.get('button[aria-label="配置Tavily"]').trigger('click')
    await wrapper.get('input[placeholder="tvly-..."]').setValue('tvly-test')
    expect(wrapper.emitted('edit')).toEqual([[{ domain: 'tools', action: 'updateTavilyApiKey', value: 'tvly-test' }]])
  })
})
