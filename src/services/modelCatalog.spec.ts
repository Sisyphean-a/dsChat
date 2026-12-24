import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAllLocalDocs, removeLocalDoc } from './localDocStorage'
import {
  loadModelCatalog,
  refreshModelCatalog,
  type CatalogSource,
} from './modelCatalog'

let fetchMock = vi.fn()
let sourceSequence = 0

function createSource(overrides: Partial<CatalogSource> = {}): CatalogSource {
  sourceSequence += 1
  return {
    configId: `catalog-test-${sourceSequence}`,
    baseUrl: 'https://api.example.com/v1',
    apiKey: 'sk-test-secret',
    ...overrides,
  }
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  const docs = await loadAllLocalDocs<{ _id: string }>('model-catalog')
  await Promise.all(docs.map((doc) => removeLocalDoc(doc._id)))
})

describe('modelCatalog', () => {
  it('临时模式可请求模型列表但不写入本地缓存', async () => {
    const source = createSource()
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: [{ id: 'temporary' }] }))
    const catalog = await refreshModelCatalog(source, new AbortController().signal, false)
    expect(catalog.ids).toEqual(['temporary'])
    expect(await loadModelCatalog(source)).toBeNull()
  })

  it('requests GET /models with bearer auth and preserves unique original IDs', async () => {
    const source = createSource({
      baseUrl: ' https://api.example.com/v1/ ',
      apiKey: ' secret-key ',
    })
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)
    fetchMock.mockResolvedValueOnce(jsonResponse({
      object: 'list',
      data: [
        { id: 'OpenAI/GPT-4o' },
        { id: 'openai/gpt-4o' },
        { id: 'OpenAI/GPT-4o' },
        { id: 'DeepSeek/DeepSeek-V3:free' },
      ],
      has_more: false,
    }))
    const controller = new AbortController()

    const catalog = await refreshModelCatalog(source, controller.signal)

    expect(catalog).toEqual({
      ids: ['OpenAI/GPT-4o', 'openai/gpt-4o', 'DeepSeek/DeepSeek-V3:free'],
      fetchedAt: 1_700_000_000_000,
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('https://api.example.com/v1/models', {
      method: 'GET',
      headers: { Authorization: 'Bearer secret-key' },
      redirect: 'error',
      signal: controller.signal,
    })

    fetchMock.mockClear()
    await expect(loadModelCatalog(source)).resolves.toEqual(catalog)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  const responseShapes: Array<[string, unknown]> = [
    ['top-level string array', ['OpenAI/GPT-4o', 'openai/gpt-4o', 'OpenAI/GPT-4o']],
    ['top-level object array', [{ id: 'OpenAI/GPT-4o' }, { id: 'openai/gpt-4o' }]],
    ['data string array', { data: ['OpenAI/GPT-4o', 'openai/gpt-4o'] }],
    ['models string array', { models: ['OpenAI/GPT-4o', 'openai/gpt-4o'] }],
    ['models object array', { models: [{ id: 'OpenAI/GPT-4o' }, { id: 'openai/gpt-4o' }, { id: 'OpenAI/GPT-4o' }] }],
  ]

  it.each(responseShapes)('accepts %s responses', async (_label, payload) => {
    const source = createSource()
    fetchMock.mockResolvedValueOnce(jsonResponse(payload))

    const catalog = await refreshModelCatalog(source, new AbortController().signal)

    expect(catalog.ids).toEqual(['OpenAI/GPT-4o', 'openai/gpt-4o'])
    expect(Number.isFinite(catalog.fetchedAt)).toBe(true)
  })

  it('follows has_more pagination with the standard after cursor', async () => {
    const source = createSource({ baseUrl: 'https://gateway.example.com/openai/' })
    fetchMock
      .mockResolvedValueOnce(jsonResponse({
        data: [{ id: 'Provider/Alpha' }],
        has_more: true,
        last_id: 'Provider/Alpha',
      }))
      .mockResolvedValueOnce(jsonResponse({
        data: [{ id: 'Provider/Alpha' }, { id: 'Provider/Beta' }],
        has_more: true,
      }))
      .mockResolvedValueOnce(jsonResponse({
        models: [{ id: 'Provider/Gamma' }],
        has_more: false,
      }))

    const catalog = await refreshModelCatalog(source, new AbortController().signal)

    expect(catalog.ids).toEqual(['Provider/Alpha', 'Provider/Beta', 'Provider/Gamma'])
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      'https://gateway.example.com/openai/models',
      'https://gateway.example.com/openai/models?after=Provider%2FAlpha',
      'https://gateway.example.com/openai/models?after=Provider%2FBeta',
    ])
  })

  const failureCases: Array<[string, () => void]> = [
    ['empty response body', () => {
      fetchMock.mockResolvedValueOnce(new Response('', { status: 200 }))
    }],
    ['empty model list', () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ data: [] }))
    }],
    ['HTTP failure', () => {
      fetchMock.mockResolvedValueOnce(new Response(
        'sk-preserve https://models.example.com/v1',
        { status: 502 },
      ))
    }],
    ['network failure', () => {
      fetchMock.mockRejectedValueOnce(new Error('sk-preserve https://models.example.com/v1'))
    }],
    ['invalid JSON', () => {
      fetchMock.mockResolvedValueOnce(new Response('{bad', { status: 200 }))
    }],
    ['malformed payload', () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ data: 'nope' }))
    }],
    ['invalid model item', () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ data: [{ id: 'ok' }, { id: ' ' }] }))
    }],
    ['malformed pagination flag', () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ data: [{ id: 'ok' }], has_more: 'yes' }))
    }],
  ]

  it.each(failureCases)('rejects %s without overwriting cache or leaking credentials', async (_label, arrange) => {
    const source = createSource({
      baseUrl: 'https://models.example.com/v1',
      apiKey: 'sk-preserve',
    })
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: [{ id: 'old/model' }] }))
    const old = await refreshModelCatalog(source, new AbortController().signal)

    fetchMock.mockReset()
    arrange()
    let error: unknown
    try {
      await refreshModelCatalog(source, new AbortController().signal)
    } catch (caught) {
      error = caught
    }

    expect(error).toBeInstanceOf(Error)
    const message = (error as Error).message
    expect(message).not.toContain('sk-preserve')
    expect(message).not.toContain('models.example.com')
    await expect(loadModelCatalog(source)).resolves.toEqual(old)
  })

  it('keeps old cache when a later page fails or repeats a cursor', async () => {
    const source = createSource({
      baseUrl: 'https://models.example.com/v1',
      apiKey: 'sk-page',
    })
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: [{ id: 'old/model' }] }))
    const old = await refreshModelCatalog(source, new AbortController().signal)

    fetchMock.mockReset()
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ data: [{ id: 'new/a' }], has_more: true }))
      .mockResolvedValueOnce(new Response('page failed', { status: 500 }))
    await expect(refreshModelCatalog(source, new AbortController().signal))
      .rejects.toThrow('HTTP 500')
    await expect(loadModelCatalog(source)).resolves.toEqual(old)

    fetchMock.mockReset()
    fetchMock
      .mockResolvedValueOnce(jsonResponse({
        data: [{ id: 'new/a' }],
        has_more: true,
        last_id: 'cursor-1',
      }))
      .mockResolvedValueOnce(jsonResponse({
        data: [{ id: 'new/b' }],
        has_more: true,
        last_id: 'cursor-1',
      }))
    await expect(refreshModelCatalog(source, new AbortController().signal))
      .rejects.toThrow('游标重复')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await expect(loadModelCatalog(source)).resolves.toEqual(old)
  })

  it('does not overwrite cache when aborted before or during refresh', async () => {
    const source = createSource({
      baseUrl: 'https://models.example.com/v1',
      apiKey: 'sk-abort',
    })
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: [{ id: 'old/model' }] }))
    const old = await refreshModelCatalog(source, new AbortController().signal)
    fetchMock.mockReset()

    const preAborted = new AbortController()
    preAborted.abort()
    await expect(refreshModelCatalog(source, preAborted.signal))
      .rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).not.toHaveBeenCalled()

    fetchMock.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('Aborted', 'AbortError'))
      }, { once: true })
    }))
    const controller = new AbortController()
    const pending = refreshModelCatalog(source, controller.signal)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    await expect(loadModelCatalog(source)).resolves.toEqual(old)
  })

  it('匿名请求不携带认证信息，填入密钥后不能复用公开目录', async () => {
    const source = createSource({ apiKey: '   ' })
    const account = { ...source, apiKey: 'account-key' }
    fetchMock.mockResolvedValueOnce(jsonResponse(['public'])).mockResolvedValueOnce(jsonResponse(['private']))
    await refreshModelCatalog(source, new AbortController().signal)
    const request = fetchMock.mock.calls[0]![1] as RequestInit
    expect(new Headers(request.headers).has('Authorization')).toBe(false)
    expect(request.credentials).toBe('omit')
    await expect(loadModelCatalog(account)).resolves.toBeNull()
    await refreshModelCatalog(account, new AbortController().signal)
    expect(fetchMock.mock.calls[1]![1].headers.Authorization).toBe('Bearer account-key')
    await expect(loadModelCatalog(source)).resolves.toBeNull()
  })

  it.each([401, 403])('匿名访问被拒绝时提示填写密钥，HTTP %i', async status => {
    fetchMock.mockResolvedValueOnce(jsonResponse({}, status))
    await expect(refreshModelCatalog(createSource({ apiKey: '' }), new AbortController().signal))
      .rejects.toThrow('填写 API Key')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('makes no request for missing address or non-HTTPS sources', async () => {
    const source = createSource()
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: [{ id: 'cached/model' }] }))
    await refreshModelCatalog(source, new AbortController().signal)
    fetchMock.mockReset()

    await expect(refreshModelCatalog({ ...source, baseUrl: ' ' }, new AbortController().signal))
      .rejects.toThrow('模型服务地址缺失')
    await expect(refreshModelCatalog({ ...source, baseUrl: 'http://models.example.com/v1' }, new AbortController().signal))
      .rejects.toThrow('必须使用 HTTPS')
    await expect(refreshModelCatalog({ ...source, baseUrl: 'https://user:pass@models.example.com/v1' }, new AbortController().signal))
      .rejects.toThrow('用户名或密码')
    expect(fetchMock).not.toHaveBeenCalled()

    await expect(loadModelCatalog({ ...source, apiKey: '   ' })).resolves.toBeNull()
    await expect(loadModelCatalog({ ...source, baseUrl: 'http://models.example.com/v1' })).rejects.toThrow('HTTPS')
    expect(fetchMock).not.toHaveBeenCalled()
    await expect(loadModelCatalog(source)).resolves.toMatchObject({ ids: ['cached/model'] })
  })

  it('isolates cache per config with a hashed URL/key fingerprint and stores no raw secrets', async () => {
    const configA = createSource({
      configId: 'catalog-isolation-a',
      baseUrl: 'https://first.example.com/v1',
      apiKey: 'sk-first-secret',
    })
    const configB = createSource({
      configId: 'catalog-isolation-b',
      baseUrl: 'https://second.example.com/api',
      apiKey: 'sk-second-secret',
    })
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ data: [{ id: 'first/model' }] }))
      .mockResolvedValueOnce(jsonResponse({ data: [{ id: 'second/model' }] }))

    await refreshModelCatalog(configA, new AbortController().signal)
    await refreshModelCatalog(configB, new AbortController().signal)

    await expect(loadModelCatalog(configA)).resolves.toMatchObject({ ids: ['first/model'] })
    await expect(loadModelCatalog(configB)).resolves.toMatchObject({ ids: ['second/model'] })
    fetchMock.mockClear()

    await expect(loadModelCatalog({ ...configA, apiKey: 'sk-other' })).resolves.toBeNull()
    await expect(loadModelCatalog({ ...configA, baseUrl: 'https://first.example.com/v2' })).resolves.toBeNull()
    await expect(loadModelCatalog({ ...configA, configId: 'catalog-isolation-c' })).resolves.toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()

    const docs = await loadAllLocalDocs('model-catalog')
    expect(docs).toHaveLength(2)
    const serialized = JSON.stringify(docs)
    for (const secret of [
      'sk-first-secret',
      'sk-second-secret',
      'https://first.example.com/v1',
      'https://second.example.com/api',
    ]) {
      expect(serialized).not.toContain(secret)
    }

    fetchMock.mockResolvedValueOnce(jsonResponse({ data: [{ id: 'first/updated' }] }))
    await refreshModelCatalog({ ...configA, apiKey: 'sk-first-updated' }, new AbortController().signal)
    const docsAfterRefresh = await loadAllLocalDocs('model-catalog')
    expect(docsAfterRefresh).toHaveLength(2)
    expect(JSON.stringify(docsAfterRefresh)).not.toContain('sk-first-updated')
    await expect(loadModelCatalog({ ...configA, apiKey: 'sk-first-updated' }))
      .resolves.toMatchObject({ ids: ['first/updated'] })
    await expect(loadModelCatalog(configA)).resolves.toBeNull()
    await expect(loadModelCatalog(configB)).resolves.toMatchObject({ ids: ['second/model'] })
  })
})
