import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const scriptPath = resolve(process.cwd(), 'scripts/prepare-offline-package.mjs')
const tempDirs: string[] = []

afterEach(() => {
  tempDirs.forEach((dir) => rmSync(dir, { force: true, recursive: true }))
  tempDirs.length = 0
})

describe('prepare-offline-package', () => {
  it('replaces the previous offline plugin directory with the current dist output', () => {
    mkdirSync('.tmp', { recursive: true })
    const fixtureDir = mkdtempSync(resolve('.tmp/dschat-package-'))
    tempDirs.push(fixtureDir)

    mkdirSync(join(fixtureDir, 'dist', 'assets'), { recursive: true })
    writeFileSync(join(fixtureDir, 'dist', 'index.html'), '<!doctype html><title>dsChat</title>')
    writeFileSync(join(fixtureDir, 'dist', 'assets', 'index.js'), 'console.log("ready")')
    copyFileSync('plugin.json', join(fixtureDir, 'plugin.json'))
    cpSync('preload', join(fixtureDir, 'preload'), { recursive: true })
    writeFileSync(join(fixtureDir, 'logo.png'), 'fake-png-content')
    mkdirSync(join(fixtureDir, 'package', 'assets'), { recursive: true })
    writeFileSync(join(fixtureDir, 'package', 'assets', 'index-old.js'), 'console.log("stale")')

    const result = spawnSync(process.execPath, [scriptPath], {
      cwd: fixtureDir,
      encoding: 'utf8',
    })

    expect(result.status, result.stderr).toBe(0)
    expect(existsSync(join(fixtureDir, 'package', 'assets', 'index-old.js'))).toBe(false)
    expect(readFileSync(join(fixtureDir, 'package', 'assets', 'index.js'), 'utf8')).toContain('ready')
    expect(readFileSync(join(fixtureDir, 'package', 'index.html'), 'utf8')).toContain('dsChat')
    expect(readFileSync(join(fixtureDir, 'package', 'logo.png'), 'utf8')).toContain('fake-png-content')
    // Electron 22 只能用 CommonJS 加载入口；新版 Node 默认允许 require(ESM)，需关闭该能力。
    const flags = process.allowedNodeEnvironmentFlags.has('--no-experimental-require-module')
      ? ['--no-experimental-require-module'] : []
    for (const cwd of [fixtureDir, join(fixtureDir, 'package')]) {
      const load = spawnSync(process.execPath, [...flags, '-e', `
        global.window = {}
        require('./' + require('./plugin.json').preload)
        require('node:assert/strict').equal(typeof window.dsChatDocuments.read, 'function')
      `], { cwd, encoding: 'utf8' })
      expect(load.status, load.stderr).toBe(0)
    }

    const manifest = JSON.parse(
      readFileSync(join(fixtureDir, 'package', 'plugin.json'), 'utf8'),
    ) as Record<string, unknown>

    expect(manifest.main).toBe('index.html')
    expect(manifest.logo).toBe('logo.png')
    expect(manifest.development).toBeUndefined()
  })
})
