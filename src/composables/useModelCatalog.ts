import { computed, inject, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { loadModelCatalog, refreshModelCatalog, type CatalogSource, type ModelCatalog } from '../services/modelCatalog'

const DAY = 24 * 60 * 60 * 1000

export function useModelCatalog(source: () => CatalogSource) {
  const temporary = inject<Ref<boolean | undefined>>('temporaryMode', ref(false))
  const catalog = shallowRef<ModelCatalog | null>(null)
  const pending = ref(false)
  const error = ref('')
  const open = ref(false)
  let request: AbortController | undefined
  const ready = computed(() => Boolean(source().baseUrl.trim()))

  function close() {
    request?.abort()
    request = undefined
    pending.value = false
    open.value = false
    error.value = ''
    catalog.value = null
  }

  // 凭据编辑过程中不能把旧密钥自动发往正在输入的新地址。
  watch([() => source().configId, () => source().apiKey, () => source().baseUrl], close, { flush: 'sync' })
  onScopeDispose(close)

  async function load(force = false) {
    open.value = true
    if (pending.value || !ready.value) return
    const snapshot = source()
    const controller = new AbortController()
    request = controller
    pending.value = true
    error.value = ''
    try {
      if (!force && !temporary.value) {
        const cached = await loadModelCatalog(snapshot)
        if (controller.signal.aborted) return
        catalog.value = cached
        if (cached && Date.now() - cached.fetchedAt < DAY) return
      }
      const result = await refreshModelCatalog(snapshot, controller.signal, !temporary.value)
      if (!controller.signal.aborted) catalog.value = result
    } catch (cause) {
      if (!controller.signal.aborted) error.value = cause instanceof Error ? cause.message : '获取模型失败'
    } finally {
      if (request === controller) {
        pending.value = false
        request = undefined
      }
    }
  }

  return { catalog, pending, error, ready, open, load, close }
}
