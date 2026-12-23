const fs = require('node:fs')
const path = require('node:path')
const { Buffer } = require('node:buffer')
const { randomUUID } = require('node:crypto')

// 只暴露文档操作；文件名编码后不含路径分隔符，在大小写不敏感的文件系统上也不会冲突。
function directory() {
  if (typeof utools.getPluginLocalDataPath !== 'function') {
    throw new Error('当前 uTools 不支持插件本地数据目录，请升级 uTools。')
  }
  return path.join(utools.getPluginLocalDataPath(), 'documents')
}

function fileFor(id) {
  if (typeof id !== 'string' || !id) throw new Error('无效的本地文档 ID')
  return path.join(directory(), `${Buffer.from(id).toString('hex')}.json`)
}

function read(id) {
  try {
    return fs.readFileSync(fileFor(id), 'utf8')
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
  try {
    return fs.readdirSync(directory())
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
