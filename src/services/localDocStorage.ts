import type { BaseDoc } from '../types/chat'

const LOCAL_DOC_KEY_PREFIX = 'dsChat/doc/'
const memoryStore = new Map<string, BaseDoc>()

export async function loadLocalDoc<T extends BaseDoc>(id: string): Promise<T | null> {
  const doc = readLocalDoc(id)
  return doc ? cloneSerializable(doc as T) : null
}

export async function loadAllLocalDocs<T extends BaseDoc>(prefix: string, onReadError?: (error: unknown) => void): Promise<T[]> {
  const docs = listLocalDocs(prefix, onReadError)
  return docs.map((doc) => cloneSerializable(doc as T))
}

export async function saveLocalDoc<T extends BaseDoc>(doc: T): Promise<T> {
  const current = readLocalDoc(doc._id)
  const next = cloneSerializable({
    ...doc,
    _rev: createLocalRevision(current?._rev),
  }) as T

  writeLocalDoc(next)
  return cloneSerializable(next)
}

export async function removeLocalDoc(id: string): Promise<void> {
  const files = pluginDocuments()
  if (files || hasWindowLocalStorage()) {
    window.localStorage?.removeItem(createLocalDocKey(id))
    files?.remove(id)
    return
  }

  memoryStore.delete(id)
}

function pluginDocuments(): Window['dsChatDocuments'] {
  if (typeof window === 'undefined') return undefined
  if (window.utools && !window.dsChatDocuments) {
    throw new Error('插件本地存储未加载，请检查 preload.js。')
  }
  return window.dsChatDocuments
}

function listLocalDocs(prefix: string, onReadError?: (error: unknown) => void): BaseDoc[] {
  const files = pluginDocuments()
  if (!files && !hasWindowLocalStorage()) {
    return [...memoryStore.values()].filter((doc) => doc._id.startsWith(prefix))
  }

  // 迁移会改变旧存储的下标，先收集完整键集合。
  const ids = new Set(files?.list().filter(id => id.startsWith(prefix)))
  const storage = window.localStorage
  for (let index = 0; index < storage?.length; index += 1) {
    const key = storage.key(index)
    if (key?.startsWith(createLocalDocKey(prefix))) ids.add(key.slice(LOCAL_DOC_KEY_PREFIX.length))
  }
  const docs: BaseDoc[] = []
  for (const id of ids) {
    try {
      const doc = readLocalDoc(id)
      if (doc) docs.push(doc)
    } catch (error) {
      // 仅允许显式接收错误的列表展示方继续读取；同步和迁移仍严格失败。
      if (!onReadError) throw error
      onReadError(error)
    }
  }
  return docs
}

function readLocalDoc(id: string): BaseDoc | null {
  const files = pluginDocuments()
  const stored = files?.read(id)
  if (stored != null) return parseStoredDoc(stored, id)
  if (!hasWindowLocalStorage()) return memoryStore.get(id) ?? null

  const key = createLocalDocKey(id)
  const raw = window.localStorage.getItem(key)
  if (raw === null) return null
  const doc = parseStoredDoc(raw, id)
  if (files) {
    // 旧版页面数据仅在文件不存在时迁移，写入并回读一致后才移除旧副本。
    files.write(id, raw)
    if (files.read(id) !== raw) throw new Error(`本地文档迁移校验失败：${id}`)
    window.localStorage.removeItem(key)
  }
  return doc
}

function writeLocalDoc(doc: BaseDoc): void {
  const files = pluginDocuments()
  if (files) {
    files.write(doc._id, JSON.stringify(doc))
    return
  }
  if (hasWindowLocalStorage()) {
    try {
      window.localStorage.setItem(createLocalDocKey(doc._id), JSON.stringify(doc))
    } catch (error) {
      throw createLocalStorageWriteError(doc._id, error)
    }
    return
  }

  memoryStore.set(doc._id, cloneSerializable(doc))
}

function parseStoredDoc(raw: string, key: string): BaseDoc {
  try {
    const doc = JSON.parse(raw) as BaseDoc
    if (doc?._id !== key) throw new Error('文档 ID 不匹配')
    return doc
  } catch (error) {
    const detail = error instanceof Error && error.message.trim() ? `：${error.message}` : ''
    throw new Error(`本地存储数据损坏（${key}）${detail}`, { cause: error })
  }
}

function createLocalStorageWriteError(id: string, error: unknown): Error {
  const name = error instanceof DOMException ? error.name : ''
  const message = name === 'QuotaExceededError'
    ? `浏览器本地存储空间不足，无法保存 ${id}。请删除部分历史会话或图片后重试。`
    : `浏览器本地存储写入失败，无法保存 ${id}。`
  return new Error(message, { cause: error })
}

function createLocalDocKey(id: string): string {
  return `${LOCAL_DOC_KEY_PREFIX}${id}`
}

function createLocalRevision(revision?: string): string {
  if (!revision) {
    return '1-local'
  }

  const current = Number.parseInt(revision, 10) || 1
  return `${current + 1}-local`
}

function hasWindowLocalStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
}

function cloneSerializable<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
