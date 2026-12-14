<script setup lang="ts">
import { computed } from 'vue'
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
  <section class="settings-page" aria-labelledby="settings-general-title">
    <header class="page-heading">
      <p class="eyebrow">显示与本地数据</p>
      <h3 id="settings-general-title">通用</h3>
    </header>

    <div class="settings-grid two-columns">
      <article class="setting-card">
        <div class="setting-card-head">
          <div>
            <h4>外观</h4>
          </div>
        </div>
        <div class="stacked-controls">
          <div class="control-row">
            <span class="control-label">主题</span>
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
          <div class="control-row">
            <span class="control-label">字体大小</span>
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
        </div>
      </article>

      <article class="setting-card">
        <div class="setting-card-head">
          <div>
            <h4>存储</h4>
            <p>控制哪些数据会进入 uTools 数据库。</p>
          </div>
        </div>
        <ModelPicker
          class="storage-picker"
          :disabled="props.saving"
          :model-value="props.settings.utoolsUploadMode"
          :options="uploadModePickerOptions"
          panel-direction="down"
          @select="emit('edit', { domain: 'general', field: 'utoolsUploadMode', value: $event as 'all-data' | 'local-only' | 'settings-only' })"
        />
        <p v-if="props.isBrowserMode" class="hint-row">浏览器预览模式仅使用本地存储。</p>
      </article>
    </div>
    <article class="setting-card">
      <div class="setting-card-head">
        <div>
          <h4>快捷入口</h4>
          <p>分别选择对话首页和 uTools 面板中的入口。隐藏入口不影响快捷面板内切换任务。</p>
        </div>
      </div>
      <div class="quick-grid">
        <span>任务</span><span>对话首页</span><span>uTools 面板</span>
        <template v-for="task in taskCodes" :key="task">
          <strong>AI {{ tasks[task] }}</strong>
          <label v-for="location in locations" :key="location">
            <input type="checkbox" :disabled="saving"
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
.quick-grid { display: grid; grid-template-columns: 1.3fr 1fr 1fr; align-items: center; font-size: .85rem; text-align: center; }
.quick-grid span { color: var(--text-muted); padding-bottom: 6px; }
.quick-grid strong, .quick-grid span:first-child { text-align: left; }
.quick-grid strong { font-weight: 500; }
.quick-grid label { display: grid; place-items: center; padding: 8px; cursor: pointer; }
.quick-grid input { margin: 0; width: 16px; height: 16px; accent-color: var(--accent); cursor: pointer; }
</style>
