import type { BaseDoc } from '../types/chat'
import { normalizeHttpsEndpoint } from './endpointValidation'
import { loadLocalDoc, saveLocalDoc } from './localDocStorage'

export interface CatalogSource {
  configId: string
  baseUrl: string
  apiKey: string
}

export interface ModelCatalog {
  ids: string[]
  fetchedAt: number
}

interface ModelCatalogDoc extends BaseDoc, ModelCatalog {
  type: 'model-catalog'
  fingerprint: string
}

interface PreparedSource extends CatalogSource {
  fingerprint: string
}

interface CatalogPage {
  ids: string[]
  hasMore: boolean
  cursor: string | null
}

const CATALOG_DOC_PREFIX = 'model-catalog:'

export async function loadModelCatalog(source: CatalogSource): Promise<ModelCatalog | null> {
  const prepared = await requireSource(source)
  const doc = await loadLocalDoc<ModelCatalogDoc>(createCatalogDocId(prepared.configId))
  return parseCachedCatalog(doc, prepared.fingerprint)
}

export async function refreshModelCatalog(source: CatalogSource, signal: AbortSignal, cache = true): Promise<ModelCatalog> {
  const prepared = await requireSource(source)
  signal.throwIfAborted()
  const ids = await fetchCatalogIds(prepared, signal)
  signal.throwIfAborted()

  const fetchedAt = Date.now()
  if (cache) await saveLocalDoc<ModelCatalogDoc>({
    _id: createCatalogDocId(prepared.configId),
    type: 'model-catalog',
    fingerprint: prepared.fingerprint,
    ids,
    fetchedAt,
  })
  return { ids, fetchedAt }
}

async function requireSource(source: CatalogSource): Promise<PreparedSource> {
  const configId = source.configId.trim()
  if (!configId) throw new Error('模型配置标识缺失。')

  const apiKey = source.apiKey.trim()

  const baseUrl = normalizeHttpsEndpoint(source.baseUrl, '模型服务地址').replace(/\/+$/, '')
  const fingerprint = await createSourceFingerprint(baseUrl, apiKey)
  return { configId, baseUrl, apiKey, fingerprint }
}

async function createSourceFingerprint(baseUrl: string, apiKey: string): Promise<string> {
  const data = new TextEncoder().encode(JSON.stringify([baseUrl, apiKey]))
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function fetchCatalogIds(source: PreparedSource, signal: AbortSignal): Promise<string[]> {
  const ids = new Set<string>()
  const seenCursors = new Set<string>()
  let cursor: string | null = null

  while (true) {
    signal.throwIfAborted()
    const response = await requestModelsPage(buildModelsUrl(source.baseUrl, cursor), source.apiKey, signal)
    const payload = await readResponsePayload(response, signal)
    const page = parseCatalogPage(payload)
    if (page.ids.length === 0) throw new Error('模型列表为空。')

    for (const id of page.ids) ids.add(id)

    if (!page.hasMore) break
    if (!page.cursor) throw new Error('模型列表缺少下一页游标。')
    if (seenCursors.has(page.cursor)) {
      throw new Error('模型列表分页失败：游标重复。')
    }
    seenCursors.add(page.cursor)
    cursor = page.cursor
  }

  return [...ids]
}

async function requestModelsPage(url: string, apiKey: string, signal: AbortSignal): Promise<Response> {
  let response: Response
  try {
    response = await fetch(url, {
      method: 'GET',
      ...(apiKey ? { headers: { Authorization: `Bearer ${apiKey}` } } : { credentials: 'omit' }),
      redirect: 'error',
      signal,
    })
  } catch {
    signal.throwIfAborted()
    throw new Error('模型列表请求失败，请检查网络和服务地址。')
  }

  if (!response.ok) {
    const authError = response.status === 401 || response.status === 403
    const reason = authError
      ? (apiKey ? '请检查 API Key 和模型列表权限' : '无法匿名获取模型列表，请填写 API Key 后重试')
      : response.status === 404 ? '未找到模型列表接口，请核对服务地址' : '模型列表请求失败'
    throw new Error(`${reason}（HTTP ${response.status}）。`)
  }
  return response
}

async function readResponsePayload(response: Response, signal: AbortSignal): Promise<unknown> {
  let raw: string
  try {
    raw = await response.text()
  } catch {
    signal.throwIfAborted()
    throw new Error('模型列表响应读取失败。')
  }

  if (!raw.trim()) throw new Error('模型列表响应为空。')
  try {
    return JSON.parse(raw) as unknown
  } catch {
    throw new Error('模型列表接口未返回有效的 JSON。')
  }
}

function parseCatalogPage(payload: unknown): CatalogPage {
  const page = Array.isArray(payload) ? { data: payload } : payload
  if (!isObject(page)) throw new Error('模型列表响应格式无效。')
  const items = page.data ?? page.models
  if (!Array.isArray(items)) throw new Error('模型列表响应格式无效：缺少模型数组。')
  const ids = items.map(item => {
    const id = isObject(item) ? item.id : item
    if (typeof id !== 'string' || !id.trim()) throw new Error('模型列表响应格式无效：模型 ID 无效。')
    return id.trim()
  })

  const { has_more: hasMore = false, last_id: lastId } = page
  if (typeof hasMore !== 'boolean' || (lastId != null && typeof lastId !== 'string')) {
    throw new Error('模型列表分页信息无效。')
  }
  return { ids, hasMore, cursor: lastId?.trim() || ids.at(-1) || null }
}

function buildModelsUrl(baseUrl: string, cursor: string | null): string {
  const endpoint = `${baseUrl}/models`
  if (cursor === null) return endpoint
  const url = new URL(endpoint)
  url.searchParams.set('after', cursor)
  return url.toString()
}

function parseCachedCatalog(doc: ModelCatalogDoc | null, fingerprint: string): ModelCatalog | null {
  if (!doc || doc.type !== 'model-catalog' || doc.fingerprint !== fingerprint) return null
  if (!Array.isArray(doc.ids) || doc.ids.length === 0) return null
  if (!doc.ids.every((id) => typeof id === 'string' && id.trim().length > 0)) return null
  if (typeof doc.fetchedAt !== 'number' || !Number.isFinite(doc.fetchedAt)) return null
  return { ids: [...doc.ids], fetchedAt: doc.fetchedAt }
}

function createCatalogDocId(configId: string): string {
  return `${CATALOG_DOC_PREFIX}${configId}`
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}


