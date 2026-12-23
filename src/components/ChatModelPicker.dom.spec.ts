import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import ChatModelPicker from './ChatModelPicker.vue'

it('对话中只切换模型，快捷任务仍可进入配置', async () => {
  const wrapper = mount(ChatModelPicker, { props: {
    disabled: false,
    current: { configId: 'test', model: 'a' },
    groups: [{ configId: 'test', label: 'Test', models: ['a', 'b'] }],
  } })
  await wrapper.get('.trigger').trigger('click')
  expect(wrapper.text()).not.toContain('管理模型配置')
  await wrapper.get('button[aria-pressed="false"]').trigger('click')
  expect(wrapper.emitted('select')).toEqual([[{ configId: 'test', model: 'b' }]])

  const onManage = vi.fn()
  await wrapper.setProps({ onManage })
  await wrapper.get('.trigger').trigger('click')
  await wrapper.get('.manage').trigger('click')
  expect(onManage).toHaveBeenCalledOnce()
  wrapper.unmount()
})
