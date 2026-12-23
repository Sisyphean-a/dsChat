<script setup lang="ts">
import { PhCaretDown } from '@phosphor-icons/vue'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type { ModelChoice, modelGroups } from '../composables/modelSelection'

const props = defineProps<{
  groups: ReturnType<typeof modelGroups>
  current: ModelChoice
  recent?: (ModelChoice & { label: string })[]
  disabled: boolean
  below?: boolean
  onManage?: () => void
}>()
const emit = defineEmits<{ select: [choice: ModelChoice] }>()
const root = ref<HTMLElement>()
const search = ref<HTMLInputElement>()
const trigger = ref<HTMLButtonElement>()
const query = ref('')
const open = ref(false)
const results = computed(() => props.groups.map(group => ({ ...group,
  models: group.models.filter(model => `${group.label} ${model}`.toLowerCase().includes(query.value.trim().toLowerCase())),
})).filter(group => group.models.length))
function close() {
  open.value = false
  document.removeEventListener('pointerdown', outside)
}
function outside(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node)) close()
}
async function toggle() {
  if (open.value) return close()
  query.value = ''
  open.value = true
  document.addEventListener('pointerdown', outside)
  await nextTick()
  search.value?.focus()
}
function choose(configId: string, model: string) {
  if (!props.disabled) emit('select', { configId, model })
  close()
  trigger.value?.focus()
}
function first() {
  const group = results.value[0]
  if (group?.models[0]) choose(group.configId, group.models[0])
}
watch(() => props.disabled, close)
onBeforeUnmount(close)
</script>

<template>
  <div ref="root" class="choice" @keydown.esc.stop="close(); trigger?.focus()">
    <button type="button" ref="trigger" class="trigger" :disabled="disabled" :aria-expanded="open" title="切换模型" @click="toggle">
      <span>{{ current.model || '选择模型' }}</span><PhCaretDown :size="14" weight="bold" aria-hidden="true" />
    </button>
    <section v-if="open" :class="{ below }">
      <input ref="search" v-model="query" placeholder="搜索模型或配置" aria-label="搜索模型或配置" @keydown.enter.prevent="first" />
      <div class="options">
        <template v-if="!query && recent?.length">
          <small>最近使用</small>
          <button type="button" v-for="item in recent" :key="JSON.stringify([item.configId, item.model])"
            @click="choose(item.configId, item.model)">
            <span>{{ item.model }}</span><span>{{ item.label }}</span>
          </button>
        </template>
        <small v-if="!results.length">无匹配模型</small>
        <div v-for="group in results" :key="group.configId">
          <small>{{ group.label }}</small>
          <button type="button" v-for="model in group.models" :key="model" :aria-pressed="current.configId === group.configId && current.model === model" @click="choose(group.configId, model)">
            <span>{{ model }}</span><span v-if="current.configId === group.configId && current.model === model">✓</span>
          </button>
        </div>
      </div>
      <button v-if="onManage" type="button" class="manage" @click="close(); onManage()">管理模型配置</button>
    </section>
  </div>
</template>

<style scoped>
.choice { position: relative; min-width: 0; max-width: min(36vw, 230px); }
button, input { border: 0; color: var(--text); background: transparent; font: inherit; font-size: .84rem; }
button { display: flex; justify-content: space-between; gap: 8px; align-items: center; width: 100%; padding: 7px 10px; border-radius: 7px; cursor: pointer; }
button:disabled { opacity: .55; cursor: default; }
button:hover:not(:disabled), .trigger { background: var(--bg-hover); }
button[aria-pressed=true] { color: var(--accent-strong); background: var(--accent-soft); }
.trigger svg { flex: none; display: block; }
span { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
section { position: absolute; z-index: 20; left: 0; bottom: calc(100% + 8px); width: min(280px, 74vw); padding: 6px; border: 1px solid var(--border); border-radius: 12px; background: var(--bg); box-shadow: 0 10px 32px #0002; }
section.below { left: auto; right: 0; top: calc(100% + 8px); bottom: auto; }
input, .manage { padding: 9px; width: 100%; }
input { border-bottom: 1px solid var(--border); }
.manage { border-top: 1px solid var(--border); color: var(--text-muted); }
.options { overflow-y: auto; max-height: min(40vh, 300px); }
small { display: block; color: var(--text-muted); padding: 9px 10px 4px; overflow-wrap: anywhere; }
</style>
