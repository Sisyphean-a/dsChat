import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { codeInspectorPlugin } from 'code-inspector-plugin'
import type { Plugin } from 'vite'

function localImageCompression(): Plugin {
  const bundlePath = '/node_modules/browser-image-compression/dist/browser-image-compression'
  const cdnDefault = /https:\/\/cdn\.jsdelivr\.net\/npm\/browser-image-compression@[^/]+\/dist\/browser-image-compression\.js/g

  return {
    name: 'local-image-compression',
    enforce: 'pre',
    transform(code, id) {
      const [path, query] = id.split('?')
      const isMainBundle = path.endsWith(`${bundlePath}.mjs`)
      const isWorkerScript = path.endsWith(`${bundlePath}.js`) && new URLSearchParams(query).has('raw')
      if (!isMainBundle && !isWorkerScript) return

      if ([...code.matchAll(cdnDefault)].length !== 1) {
        throw new Error('图片压缩依赖的 Worker 默认地址已变化，请核对离线打包配置。')
      }

      // 主线程入口和内联 Worker 脚本都不得保留上游的远程默认地址。
      return code.replace(cdnDefault, '').replace('//# sourceMappingURL=browser-image-compression.js.map', '')
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  base: './',
  server: {
    port: 5123,
    strictPort: true,
  },
  optimizeDeps: {
    exclude: ['browser-image-compression'],
  },
  plugins: [
    localImageCompression(),
    vue(),
    ...(command === 'serve'
      ? [codeInspectorPlugin({ bundler: 'vite' })]
      : []),
  ],
  test: {
    environment: 'jsdom',
    fileParallelism: false,
    globals: true,
  },
}))
