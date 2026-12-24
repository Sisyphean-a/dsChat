<script setup lang="ts">
import { ref, watch } from 'vue'
import ChatModelPicker from './ChatModelPicker.vue'
import { PhStar } from '@phosphor-icons/vue'
import { tasks, type Task } from '../constants/quickTasks'
import type { useQuickTask } from '../composables/useQuickTask'
import type { modelGroups } from '../composables/modelSelection'

const props = defineProps<{ temporary?: boolean; quick: ReturnType<typeof useQuickTask>; groups: ReturnType<typeof modelGroups>; transferring: boolean }>()
const emit = defineEmits<{ transfer: []; manage: [] }>()
const copyStatus = ref('')
watch(() => props.quick.output, () => { copyStatus.value = '' })
async function copy() {
  try {
    await navigator.clipboard.writeText(props.quick.output)
    copyStatus.value = '已复制'
  } catch {
    copyStatus.value = '复制失败，请手动复制'
  }
}
</script>

<template>
  <main class="quick" @keydown.esc="quick.close()" @keydown.ctrl.enter.prevent="quick.run()">
    <header>
      <button :disabled="transferring" @click="quick.close()">‹ 返回对话</button>
      <small v-if="props.temporary">临时模式</small>
      <select :value="quick.task" :disabled="quick.busy" aria-label="快捷任务" @change="quick.selectTask(($event.target as HTMLSelectElement).value as Task)">
        <option v-for="(name, key) in tasks" :key="key" :value="key">{{ name }}</option>
      </select>
      <span class="space" />
      <ChatModelPicker below :disabled="quick.busy" :groups="groups" :current="quick.current" @select="quick.choice = $event" @manage="emit('manage')" />
      <button class="pin" title="设为此任务默认模型，重复点击取消" :disabled="quick.busy" @click="quick.toggleDefault()">
        <PhStar :size="16" :weight="quick.pinned?.configId === quick.current.configId && quick.pinned?.model === quick.current.model ? 'fill' : 'regular'" />
      </button>
    </header>
    <textarea v-model="quick.input" :disabled="quick.busy" autofocus placeholder="输入或粘贴原文…" aria-label="原文" />
    <div class="bar">
      <template v-if="quick.task === 'quick-translate'">
        自动检测 →
        <select v-model="quick.language" :disabled="quick.busy" aria-label="目标语言">
          <option v-for="lang in ['简体中文','繁體中文','英语','日语','韩语','德语','法语','西班牙语']" :key="lang">{{ lang }}</option>
        </select>
      </template>
      <span class="space" />
      <button v-if="quick.busy" @click="quick.stop()">停止</button>
      <button v-else class="primary" :disabled="!quick.input.trim()" title="Ctrl + Enter" @click="quick.run()">{{ quick.output ? '重新' : '' }}{{ tasks[quick.task] }}</button>
    </div>
    <div class="result" aria-live="polite">{{ quick.output || (quick.busy ? '正在处理…' : '') }}</div>
    <div v-if="quick.error" role="alert">{{ quick.error }}</div>
    <footer>
      <button :disabled="!quick.result || transferring" @click="emit('transfer')">转入新对话 ↗</button>
      <span class="space" />
      <button :disabled="!quick.output || quick.busy" @click="copy">{{ copyStatus || (quick.task === 'quick-translate' ? '复制译文' : '复制结果') }}</button>
    </footer>
  </main>
</template>

<style scoped>
.quick { display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; background: var(--bg); color: var(--text); padding: 0 18px; }
header, footer, .bar { display: flex; align-items: center; gap: 8px; padding: 10px 0; color: var(--text-muted); font-size: .85rem; }
header { border-bottom: 1px solid var(--border); }
footer, .bar { border-top: 1px solid var(--border); }
.space { flex: 1; }
.pin { display: inline-flex; align-items: center; }
textarea, .result { flex: 1; min-height: 0; padding: 14px 5px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.7; }
textarea { flex: .7; background: transparent; border: 0; resize: none; color: inherit; font-family: inherit; font-size: inherit; }
button, select { font: inherit; padding: 7px 10px; border: none; border-radius: 8px; color: var(--text); background: var(--bg); cursor: pointer; }
select, button:hover { background: var(--bg-hover); }
button:disabled { cursor: default; opacity: .48; }
button.primary { background: var(--accent); color: white; padding-inline: 18px; }
[role=alert] { color: var(--danger-text, #c24136); padding: 8px; overflow: auto; max-height: 25%; }
</style>
