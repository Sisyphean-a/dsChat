<script setup lang="ts">
import { onScopeDispose, ref, watch } from 'vue'
import CopyIcon from '../icons/CopyIcon.vue'
import CheckIcon from '../icons/CheckIcon.vue'

const props = defineProps<{ text: string; label: string; compact?: boolean }>()
const feedback = ref('')
let timer: number | undefined
let version = 0
function reset() {
  version++
  window.clearTimeout(timer)
  feedback.value = ''
}
watch(() => props.text, reset)
onScopeDispose(reset)

async function copy() {
  reset()
  const current = version
  try {
    await navigator.clipboard.writeText(props.text)
    if (current !== version) return
    feedback.value = '已复制'
  } catch {
    if (current !== version) return
    feedback.value = '复制失败，请手动复制'
  }
  timer = window.setTimeout(reset, 2200)
}
</script>

<template>
  <button type="button" :aria-label="feedback || label" :title="feedback || label" @click="copy">
    <CheckIcon v-if="feedback === '已复制'" />
    <CopyIcon v-else />
    <span aria-live="polite">{{ feedback || (compact ? '' : label) }}</span>
  </button>
</template>

<style scoped>
button { display: inline-flex; align-items: center; gap: 4px; padding: 4px 6px; border: 0; border-radius: 5px; color: inherit; background: transparent; cursor: pointer; font: inherit; font-size: 0.8rem; }
button:hover { background: var(--bg-hover); }
button:focus-visible { outline: 2px solid var(--accent); }
svg { flex: none; width: 15px; height: 15px; }
span:empty { display: none; }
</style>
