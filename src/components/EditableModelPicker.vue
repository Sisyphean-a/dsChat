<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useModelCatalog } from '../composables/useModelCatalog'
import type { ProviderSettings } from '../types/chat'

const props = defineProps<{
  configId: string
  disabled: boolean
  settings: ProviderSettings
}>()
const emit = defineEmits<{
  addOption: [value: string]
  renameOption: [payload: { from: string; to: string }]
  removeOption: [value: string]
  select: [value: string]
}>()
const { catalog, error, pending, ready, open, load, close } = useModelCatalog(() => ({
  configId: props.configId, baseUrl: props.settings.baseUrl, apiKey: props.settings.apiKey,
}))
const query = ref('')
const editing = ref('')
const enabled = computed(() => new Set([...props.settings.modelOptions, props.settings.model].filter(Boolean)))
const available = computed(() => new Set(catalog.value?.ids))
const models = computed(() => {
  const term = editing.value ? '' : query.value.trim().toLowerCase()
  // 勾选时保持远端列表顺序，避免连续选择时条目跳动。
  const manual = [...enabled.value].filter(id => !available.value.has(id))
  return [...manual, ...available.value].filter(id => id.toLowerCase().includes(term))
})

function reset() {
  query.value = ''
  editing.value = ''
}
watch(open, reset)

function submit() {
  const id = query.value.trim()
  if (!id || props.disabled) return
  if (editing.value) {
    emit('renameOption', { from: editing.value, to: id })
  } else if (!enabled.value.has(id)) {
    emit('addOption', id)
  }
  reset()
}
</script>

<template>
  <div class="model-picker">
    <div class="picker-trigger">
      <select aria-label="默认模型" :value="settings.model" :disabled="disabled" @change="emit('select', ($event.target as HTMLSelectElement).value)">
        <option v-if="!settings.model" value="" disabled>请在「管理模型」中获取或添加</option>
        <option v-for="id in enabled" :key="id" :value="id">{{ id }}</option>
      </select>
      <button type="button" class="capability-toggle" :aria-expanded="open" :disabled="disabled" @click="open ? close() : load()">
        {{ open ? '完成' : '管理模型' }}
      </button>
    </div>
    <fieldset v-if="open" class="catalog" :disabled="disabled" aria-label="管理模型">
      <div class="catalog-head">
        <span>已启用 {{ enabled.size }}<template v-if="catalog"> · {{ settings.apiKey.trim() ? '发现' : '公开目录' }} {{ available.size }}</template></span>
        <button type="button" :disabled="pending || !ready" @click="load(true)">{{ pending ? '获取中…' : '刷新列表' }}</button>
      </div>
      <span v-if="!ready">填写服务地址后可获取列表，也可手动添加。</span>
      <span v-if="error" role="alert">{{ error }}{{ catalog ? ' 仍显示上次获取的列表。' : ' 可手动添加模型。' }}</span>
      <div class="catalog-search">
        <input v-model="query" :placeholder="editing ? '编辑模型 ID' : '搜索或输入模型 ID'" aria-label="模型 ID" @keydown.enter.prevent="submit" @keydown.esc.stop="reset" />
        <button type="button" :disabled="!query.trim() || (!editing && enabled.has(query.trim()))" @click="submit">{{ editing ? '保存' : '添加' }}</button>
        <button v-if="editing" type="button" @click="reset">取消</button>
      </div>
      <div class="catalog-list">
        <div v-for="id in models" :key="id" class="catalog-row">
          <label>
            <input type="checkbox" :checked="enabled.has(id)" :disabled="id === settings.model || !!editing"
              @change="enabled.has(id) ? emit('removeOption', id) : emit('addOption', id)" />
            <code>{{ id }}</code>
          </label>
          <span v-if="id === settings.model" title="先切换默认模型再取消启用">默认</span>
          <span v-if="catalog && !available.has(id)" title="当前接口未列出，仍可手动使用">未列出</span>
          <button v-if="enabled.has(id) && !available.has(id)" type="button" :aria-label="`编辑 ${id}`" @click="editing = id; query = id">编辑</button>
        </div>
        <span v-if="!models.length && !pending">{{ query ? '没有匹配项，可按完整 ID 添加。' : '暂无模型' }}</span>
      </div>
    </fieldset>
  </div>
</template>

<style scoped>
.model-picker { min-width: 0; width: 100%; }
.picker-trigger, .catalog-head, .catalog-row, .catalog-search, .catalog-row label {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.picker-trigger select, .catalog-search input, .catalog-row label { flex: 1; min-width: 0; }
.catalog {
  min-width: 0;
  margin: 8px 0 0;
  padding: 10px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg-soft);
  font-size: 0.75rem;
  color: var(--text-muted);
}
.catalog-head { justify-content: space-between; }
.catalog button { color: var(--accent-strong); white-space: nowrap; }
.catalog button:disabled { opacity: .5; }
.catalog [role="alert"] { color: var(--danger); overflow-wrap: anywhere; }
.catalog-list { max-height: 210px; overflow: auto; }
.catalog-row { padding: 5px 2px; }
.catalog-row:hover { background: var(--bg-hover); }
.catalog-row label { cursor: pointer; color: var(--text); }
.catalog-row code { overflow-wrap: anywhere; }
.catalog-row input { flex: none; accent-color: var(--accent); }
</style>
