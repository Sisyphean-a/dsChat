import { describe, expect, it } from 'vitest'
import { findModelProfile, getProviderProfile } from './providerProfiles'

describe('providerProfiles', () => {
  it('resolves provider-scoped model facts from one table', () => {
    expect(findModelProfile('deepseek', 'deepseek-flash')?.supportsImageInput).toBe(true)
    expect(findModelProfile('deepseek', 'deepseek-v4-pro')?.supportsImageInput).toBe(false)
    expect(findModelProfile('deepseek', 'deepseek-v4-flash-vision-exp')?.value).toBe('deepseek-flash')
    expect(findModelProfile('minimax', 'MiniMax-M3')?.thinking?.request).toBe('minimax-adaptive')
    expect(findModelProfile('openai', 'gpt-5.4')?.thinking?.maxEffort).toBe('xhigh')
  })


  it('matches model IDs case-insensitively and expands prefix families', () => {
    expect(findModelProfile('minimax', 'minimax-m3')?.supportsImageInput).toBe(true)
    expect(findModelProfile('kimi', 'KIMI-K3')?.thinking?.request).toBe('reasoning-effort')
    expect(findModelProfile('kimi', 'kimi-k3-lite')?.thinking?.request).toBe('reasoning-effort')
    expect(findModelProfile('kimi', 'kimi-k2.7-code-highspeed')?.supportsImageInput).toBe(false)
  })

  it('keeps provider-level defaults for protocols and temperature', () => {
    expect(getProviderProfile('openai').protocols).toEqual(['chat_completions', 'responses'])
    expect(getProviderProfile('minimax').temperatureRange).toEqual({ defaultValue: 1, max: 1, min: 0.1 })
  })
})
