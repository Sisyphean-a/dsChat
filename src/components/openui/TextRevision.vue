<script setup lang="ts">
import { computed } from 'vue'
import CopyValue from './CopyValue.vue'

const props = defineProps<{ before: string; after: string; preview: boolean }>()

// 用共同首尾界定修订区间，不让模型生成标记，也不对长文本做二次方比较。
const change = computed(() => {
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' })
  const words = (value: string) => Array.from(segmenter.segment(value), part => part.segment)
  const a = words(props.before)
  const b = words(props.after)
  const n = Math.min(a.length, b.length)
  let start = 0
  let end = 0
  while (start < n && a[start] === b[start]) start++
  while (start + end < n && a[a.length - end - 1] === b[b.length - end - 1]) end++
  return {
    prefix: a.slice(0, start).join(''),
    suffix: a.slice(a.length - end).join(''),
    removed: a.slice(start, a.length - end).join(''),
    added: b.slice(start, b.length - end).join(''),
  }
})
</script>

<template>
  <div class="revision">
    <header><b>建议</b><CopyValue v-if="!preview" label="复制修改稿" :text="after" /></header>
    <p v-if="preview || before === after">{{ after }}</p>
    <template v-else>
      <p>{{ change.prefix }}<ins>{{ change.added }}</ins>{{ change.suffix }}</p>
      <header>原文</header>
      <p class="original">{{ change.prefix }}<del>{{ change.removed }}</del>{{ change.suffix }}</p>
    </template>
  </div>
</template>

<style scoped>
header { display: flex; align-items: center; justify-content: space-between; font-size: 0.83rem; }
p { margin: 3px 0 0; white-space: pre-wrap; }
p + header { margin-top: 10px; }
.original { opacity: 0.8; }
ins { background: var(--accent-soft); text-decoration-color: var(--accent); text-underline-offset: 3px; }
del { text-decoration-color: var(--danger); }
</style>
