import { describe, expect, it } from 'vitest'
import { buildDefaultSettings, createAddedModelDraft } from './providers'

describe('默认模型', () => {
  it('仅 DeepSeek 预置模型并默认选中第一项', () => {
    expect(buildDefaultSettings().deepseek).toMatchObject({
      model: 'deepseek-v4-pro',
      modelOptions: ['deepseek-v4-pro', 'deepseek-flash'],
    })
  })

  it.each(['kimi', 'minimax', 'openai', 'custom'] as const)('新增 %s 时不预选或启用模型', provider => {
    expect(createAddedModelDraft(provider, [])).toMatchObject({ model: '', modelOptions: [] })
  })
})
