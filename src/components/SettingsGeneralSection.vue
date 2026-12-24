<script setup lang="ts">
import { computed } from 'vue'
import { PhDatabase, PhPalette, PhTextAa } from '@phosphor-icons/vue'
import { tasks, taskCodes } from '../constants/quickTasks'
import ModelPicker from './ModelPicker.vue'
import { UTOOLS_UPLOAD_MODE_OPTIONS } from '../constants/storage'
import type {
  FontSizeMode,
  ModelConfigOption,
  SettingsForm,
  ThemeMode,
  UtoolsUploadMode,
} from '../types/chat'
import type { SettingsEdit } from '../types/settingsPanel'

const props = defineProps<{
  isBrowserMode: boolean
  temporary?: boolean
  saving: boolean
  settings: SettingsForm
}>()

const emit = defineEmits<{
  edit: [edit: SettingsEdit]
}>()

const locations = ['home', 'utools'] as const
const themeCards: Array<{ label: string; value: ThemeMode }> = [
  { label: '浅色', value: 'light' },
  { label: '夜色', value: 'dark' },
]
const fontSizeCards: Array<{ label: string; value: FontSizeMode }> = [
  { label: '标准', value: 'medium' },
  { label: '大号', value: 'large' },
  { label: '特大', value: 'x-large' },
]

const uploadModePickerOptions = computed<ModelConfigOption[]>(() => {
  const shortLabels: Record<UtoolsUploadMode, string> = {
    'all-data': 'API + 对话',
    'local-only': '仅本地',
    'settings-only': '仅 API',
  }

  return UTOOLS_UPLOAD_MODE_OPTIONS.map((option) => ({
    badge: '存储',
    detail: option.label,
    label: option.label,
    shortLabel: shortLabels[option.value],
    value: option.value,
  }))
})

</script>

<template>
  <section class="settings-page" aria-label="通用">
    <article class="settings-group">
      <h4>外观与存储</h4>
      <div class="settings-list">
        <div class="preference-row">
          <span class="preference-icon"><PhPalette :size="20" /></span>
          <strong>主题</strong>
          <div class="segmented-control" role="group" aria-label="主题">
            <button
              v-for="theme in themeCards"
              :key="theme.value"
              :class="{ active: props.settings.theme === theme.value }"
              type="button"
              @click="emit('edit', { domain: 'general', field: 'theme', value: theme.value })"
            >
              {{ theme.label }}
            </button>
          </div>
        </div>
        <div class="preference-row">
          <span class="preference-icon"><PhTextAa :size="20" /></span>
          <strong>字体大小</strong>
          <div class="pill-control" role="group" aria-label="字体大小">
            <button
              v-for="fontSize in fontSizeCards"
              :key="fontSize.value"
              :class="{ active: props.settings.fontSize === fontSize.value }"
              type="button"
              @click="emit('edit', { domain: 'general', field: 'fontSize', value: fontSize.value })"
            >
              {{ fontSize.label }}
            </button>
          </div>
        </div>
        <div v-if="!props.temporary" class="preference-row">
          <span class="preference-icon"><PhDatabase :size="20" /></span>
          <div>
            <strong>数据同步</strong>
            <small>{{ isBrowserMode ? '浏览器预览仅使用本地存储' : '选择写入 uTools 数据库的内容' }}</small>
          </div>
          <div class="preference-picker">
            <ModelPicker
              class="storage-picker"
              :disabled="props.saving"
              :model-value="props.settings.utoolsUploadMode"
              :options="uploadModePickerOptions"
              panel-direction="down"
              @select="emit('edit', { domain: 'general', field: 'utoolsUploadMode', value: $event as 'all-data' | 'local-only' | 'settings-only' })"
            />
          </div>
        </div>
      </div>
    </article>
    <article class="settings-group">
      <h4>快捷入口 <small>隐藏入口后仍可在快捷面板内切换任务</small></h4>
      <div class="settings-list quick-grid">
        <span>任务</span><span>对话首页</span><span>uTools 面板</span>
        <template v-for="task in taskCodes" :key="task">
          <strong>AI {{ tasks[task] }}</strong>
          <label v-for="location in locations" :key="location">
            <input class="tool-toggle" type="checkbox" :disabled="saving"
              :aria-label="(location === 'home' ? '对话首页' : 'uTools 面板') + ' AI ' + tasks[task]"
              :checked="settings.quickEntries[location].includes(task)"
              @change="emit('edit', { domain: 'general', field: 'quickEntries', location, task, enabled: ($event.target as HTMLInputElement).checked })" />
          </label>
        </template>
      </div>
    </article>
  </section>
</template>

<style scoped>
.quick-grid {
  display: grid;
  grid-template-columns: 1.4fr 1fr 1fr;
  text-align: center;
  font-size: .86rem;
}
.quick-grid span { color: var(--text-muted); font-size: .78rem; padding: 12px 0; }
.quick-grid strong, .quick-grid span:first-child { text-align: left; }
.quick-grid strong, .quick-grid label {
  display: flex;
  align-items: center;
  padding: 10px 0;
  border-top: 1px solid var(--border);
}
.quick-grid label { justify-content: center; cursor: pointer; }
</style>
