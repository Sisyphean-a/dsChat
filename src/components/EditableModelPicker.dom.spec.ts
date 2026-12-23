import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDefaultProviderSettings } from '../constants/providers'
import { loadModelCatalog, refreshModelCatalog } from '../services/modelCatalog'
import EditableModelPicker from './EditableModelPicker.vue'

vi.mock('../services/modelCatalog', () => ({ loadModelCatalog: vi.fn(), refreshModelCatalog: vi.fn() }))

function picker(apiKey = 'test-key') {
  const settings = { ...buildDefaultProviderSettings('deepseek'), apiKey }
  return mount(EditableModelPicker, { props: { settings, configId: 'deepseek', disabled: false } })
}

describe('模型管理', () => {
  beforeEach(() => vi.resetAllMocks())

  it('按需发现、搜索和启用，不替换默认模型或自动启用整个目录', async () => {
    const id = '[官方]vendor/Model-A'
    vi.mocked(loadModelCatalog).mockResolvedValue(null)
    vi.mocked(refreshModelCatalog).mockResolvedValue({ fetchedAt: Date.now(), ids: [id, 'other'] })
    const wrapper = picker('')
    expect(refreshModelCatalog).not.toHaveBeenCalled()
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.get('select').text()).not.toContain(id)
    expect(wrapper.text()).toContain('未列出')
    await wrapper.get('input[aria-label="模型 ID"]').setValue('model-a')
    expect(wrapper.findAll('code').map(row => row.text())).toEqual([id])
    await wrapper.get('input[type="checkbox"]').setValue(true)
    expect(wrapper.emitted('addOption')).toEqual([[id]])
    expect(wrapper.emitted('select')).toBeUndefined()
  })

  it('24 小时内复用缓存，手动刷新失败保留结果并允许添加任意 ID', async () => {
    vi.mocked(loadModelCatalog).mockResolvedValue({ ids: ['cached'], fetchedAt: Date.now() })
    vi.mocked(refreshModelCatalog).mockRejectedValue(new Error('接口不可用'))
    const wrapper = picker()
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(refreshModelCatalog).not.toHaveBeenCalled()
    await wrapper.get('fieldset button').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('接口不可用')
    expect(wrapper.text()).toContain('cached')
    const input = wrapper.get('input[aria-label="模型 ID"]')
    await input.setValue('custom/proxy')
    await input.trigger('keydown.enter')
    expect(wrapper.emitted('addOption')).toEqual([['custom/proxy']])
  })

  it('过期刷新时展示旧列表，换密钥即隔离并丢弃迟到结果', async () => {
    vi.mocked(loadModelCatalog).mockResolvedValueOnce({ ids: ['old'], fetchedAt: 0 }).mockResolvedValueOnce(null)
    let finish!: () => void
    vi.mocked(refreshModelCatalog).mockImplementationOnce(() => new Promise(resolve => {
      finish = () => resolve({ ids: ['late'], fetchedAt: Date.now() })
    })).mockResolvedValueOnce({ ids: ['new'], fetchedAt: Date.now() })
    const wrapper = picker()
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('old')
    await wrapper.setProps({ settings: { ...wrapper.props('settings'), apiKey: 'other' } })
    expect(vi.mocked(refreshModelCatalog).mock.calls[0]![1].aborted).toBe(true)
    expect(wrapper.text()).not.toContain('old')
    await wrapper.get('button').trigger('click')
    await flushPromises()
    finish()
    await flushPromises()
    expect(wrapper.text()).toContain('new')
    expect(wrapper.text()).not.toContain('late')
  })
})
