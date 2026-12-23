<script setup lang="ts">
import { ref, watch } from 'vue'
import { PhClockCounterClockwise } from '@phosphor-icons/vue'
import ModelPicker from './ModelPicker.vue'
import { UTOOLS_SESSION_IDLE_TIMEOUT_OPTIONS } from '../constants/storage'
import type { ModelConfigOption, SettingsForm } from '../types/chat'
import type { ConversationRecoveryState } from '../services/conversationRecovery'
import type { SettingsEdit } from '../types/settingsPanel'

const props = defineProps<{
  recovery?: ConversationRecoveryState | null
  saving: boolean
  settings: SettingsForm
}>()

const emit = defineEmits<{
  edit: [edit: SettingsEdit]
  recover: []
}>()

const sessionIdleTimeoutPickerOptions: ModelConfigOption[] = UTOOLS_SESSION_IDLE_TIMEOUT_OPTIONS.map((option) => ({
  badge: '会话',
  detail: '',
  label: option.label,
  shortLabel: option.label,
  value: String(option.value),
}))

const recoveryNotice = ref('')
watch(() => props.recovery?.recoveredConversations, (count, _, onCleanup) => {
  recoveryNotice.value = count ? `已恢复 ${count} 个会话` : ''
  if (!count) return
  const timer = setTimeout(() => { recoveryNotice.value = '' }, 2500)
  onCleanup(() => clearTimeout(timer))
})

function selectSessionIdleTimeout(value: string): void {
  const option = UTOOLS_SESSION_IDLE_TIMEOUT_OPTIONS.find((item) => item.value === Number(value))
  if (option) {
    emit('edit', { domain: 'conversation', field: 'utoolsSessionIdleTimeoutMinutes', value: option.value })
  }
}

function updateSystemPrompt(event: Event): void {
  emit('edit', { domain: 'conversation', field: 'systemPrompt', value: (event.target as HTMLTextAreaElement).value })
}
</script>

<template>
  <section class="settings-page" aria-label="对话">
    <div class="settings-grid">
      <article class="settings-group">
        <h4>系统提示词 <small>应用于普通对话，不影响快捷任务</small></h4>
        <textarea
          class="system-prompt-input"
          :disabled="props.saving"
          :value="props.settings.systemPrompt"
          aria-label="系统提示词"
          placeholder="例如：我使用 Windows 11，请用中文简洁回答，优先提供可执行的命令。"
          rows="5"
          @input="updateSystemPrompt"
        ></textarea>
      </article>

      <article class="settings-group">
        <h4>会话</h4>
        <div class="settings-list">
          <div class="preference-row">
            <span class="preference-icon"><PhClockCounterClockwise :size="20" /></span>
            <div>
              <strong>自动开始新对话</strong>
              <small>离开 uTools 超过设定时间后，再次打开时新建对话</small>
            </div>
            <div class="preference-picker">
              <ModelPicker
                class="session-idle-timeout-picker"
                :disabled="props.saving"
                :model-value="String(props.settings.utoolsSessionIdleTimeoutMinutes)"
                :options="sessionIdleTimeoutPickerOptions"
                panel-direction="down"
                @select="selectSessionIdleTimeout"
              />
            </div>
          </div>
        </div>
      </article>
      <div
        v-if="props.recovery && !props.recovery.scanning && (props.recovery.error || props.recovery.availableConversations)"
        class="recovery-row"
      >
        <span v-if="props.recovery.error" class="settings-save-error" role="alert">{{ props.recovery.error }}</span>
        <span v-else>发现 {{ props.recovery.availableConversations }} 个可恢复的会话</span>
        <button type="button" class="ghost-button recovery-action" :disabled="props.saving" @click="emit('recover')">
          {{ props.recovery.error ? '重试' : '立即恢复' }}
        </button>
      </div>
      <div v-if="recoveryNotice" class="recovery-notice" role="status">{{ recoveryNotice }}</div>
    </div>
  </section>
</template>

<style scoped>
.recovery-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--text-muted);
  overflow-wrap: anywhere;
}

.recovery-action {
  flex: none;
  color: var(--accent);
}

.recovery-notice {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  padding: 8px 16px;
  border-radius: 8px;
  background: var(--text);
  color: var(--bg);
  pointer-events: none;
}
</style>
