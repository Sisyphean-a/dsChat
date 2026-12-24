const fs = require('node:fs')
const path = require('node:path')
const { Buffer } = require('node:buffer')
const { randomUUID } = require('node:crypto')

let documentDirectory

function directory() {
  return documentDirectory ??= resolveDirectory()
}

function resolveDirectory() {
  // 新版已有文档目录时始终以它为准；升级后不搬移或合并两套数据。
  let nativeDir
  if (typeof utools.getPluginLocalDataPath === 'function') {
    const root = utools.getPluginLocalDataPath()
    if (!root || !path.isAbsolute(root)) throw new Error('uTools 返回的插件本地数据目录无效。')
    nativeDir = path.join(root, 'documents')
    if (fs.statSync(nativeDir, { throwIfNoEntry: false })) return nativeDir
  }

  // 7.8 仅提供 getPath；新版仍能访问旧目录时沿用它，避免升级后看似空库。
  const userData = utools.getPath?.('userData')
  if (userData && path.isAbsolute(userData)) {
    const legacyDir = path.join(userData, 'ds-chat-local', 'documents')
    if (!nativeDir || fs.statSync(legacyDir, { throwIfNoEntry: false })) return legacyDir
  }
  if (nativeDir) return nativeDir
  throw new Error('无法获取 uTools 本地数据目录，请检查宿主版本和存储权限。')
}

// 只暴露文档操作；文件名编码后不含路径分隔符，在大小写不敏感的文件系统上也不会冲突。
function fileFor(id) {
  if (typeof id !== 'string' || !id) throw new Error('无效的本地文档 ID')
  return path.join(directory(), `${Buffer.from(id).toString('hex')}.json`)
}

function read(id) {
  const file = fileFor(id)
  try {
    return fs.readFileSync(file, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

function write(id, raw) {
  const target = fileFor(id)
  const dir = path.dirname(target)
  fs.mkdirSync(dir, { recursive: true })
  const temporary = path.join(dir, `${randomUUID()}.tmp`)
  try {
    // 同目录原子替换，写入中断时保留上一次完整文档。
    fs.writeFileSync(temporary, raw, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
    fs.renameSync(temporary, target)
  } finally {
    fs.rmSync(temporary, { force: true })
  }
}

function list() {
  const dir = directory()
  try {
    return fs.readdirSync(dir)
      .filter(name => /^(?:[0-9a-f]{2})+\.json$/.test(name))
      .map(name => Buffer.from(name.slice(0, -5), 'hex').toString('utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

function remove(id) {
  fs.rmSync(fileFor(id), { force: true })
}

window.dsChatDocuments = { read, write, list, remove }
