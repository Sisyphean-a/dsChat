<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { PhTranslate, PhPencilLine, PhListBullets, PhQuestion } from '@phosphor-icons/vue'
import { tasks } from './constants/quickTasks'
import ChatComposer from './components/ChatComposer.vue'
import MessageBubble from './components/MessageBubble.vue'
import ChatModelPicker from './components/ChatModelPicker.vue'
import QuickTaskPanel from './components/QuickTaskPanel.vue'
import { modelGroups } from './composables/modelSelection'
import SettingsPanel from './components/SettingsPanel.vue'
import SidebarPanel from './components/SidebarPanel.vue'
import { useMessageListAutoScroll } from './composables/useMessageListAutoScroll'
import { useChatApp } from './composables/useChatApp'
import { canActiveConversationSearchWeb } from './composables/chatAppSettings'

const app = useChatApp()
const quickIcons = {
  'quick-translate': PhTranslate,
  'quick-polish': PhPencilLine,
  'quick-summary': PhListBullets,
  'quick-explain': PhQuestion,
}
const groups = computed(() => modelGroups(app.settings.value))
const recent = computed(() => {
  const available = groups.value
  const seen = new Set<string>()
  return app.conversations.value.flatMap(conversation => {
    const source = conversation.messages.at(-1)?.source
    if (!source) return []
    const group = available.find(item => item.configId === source.configId && item.models.includes(source.model))
    const key = JSON.stringify([source.configId, source.model])
    if (!group || seen.has(key)) return []
    seen.add(key)
    return [{ configId: group.configId, label: group.label, model: source.model }]
  })
})
const {
  handleMessageListScroll,
  handleMessageListWheel,
  messageListRef,
  scrollToBottom,
  showScrollToBottomButton,
} = useMessageListAutoScroll({
  activeConversationId: app.activeConversationId,
  messages: app.messages,
})
void messageListRef
const composerFocusSignal = ref(0)
const composerFocusPosition = computed(() => app.composerFocusPosition.value)

const currentTitle = computed(() => {
  if (!app.activeConversationId.value) return '新对话'
  const target = app.conversations.value.find(c => c.id === app.activeConversationId.value)
  return target?.title || '新对话'
})
const composerPlaceholder = computed(() => {
  return `给 ${app.activeChatConfig.value.label} 发送消息...`
})
const quickPrompts = computed(() => {
  if (app.webSearch.value && canActiveConversationSearchWeb(app.settings.value)) {
    return [
      { autoSend: true, label: '今天有什么大事件吗？', prompt: '今天有什么大事件吗？' },
      { autoSend: true, label: '整理最近一周的AI新闻', prompt: '整理最近一周的AI新闻' },
      { autoSend: true, label: '今天的股市有什么变动吗？', prompt: '今天的股市有什么变动吗？' },
    ]
  }

  return [
    { autoSend: true, label: '写一段 Python 快速排序代码', prompt: '写一段 Python 快速排序代码' },
    { autoSend: true, label: '解释大语言模型', prompt: '请解释什么是大语言模型（LLM）？' },
  ]
})


function applyQuickPrompt(prompt: string, autoSend = false): void {
  app.draftMessage.value = prompt
  if (autoSend) {
    void app.sendMessage()
  }
}

function requestComposerFocus(): void {
  composerFocusSignal.value += 1
}

const initializationError = ref('')

onMounted(async () => {
  try {
    await app.initialize()
  } catch (error) {
    initializationError.value = `部分功能初始化失败：${error instanceof Error ? error.message : String(error)}`
  }
  requestComposerFocus()
})

watch(app.pluginEnterSignal, () => {
  requestComposerFocus()
})
</script>

<template>
  <div class="app-shell">
    <QuickTaskPanel v-if="app.quick.active" :quick="app.quick" :groups="groups" :temporary="app.temporary.value"
      :transferring="app.isSending.value" @manage="app.openSettings" @transfer="app.transferQuick" />
    <template v-else>
    <SidebarPanel
      :active-conversation-id="app.activeConversationId.value"
      :collapsed="app.isSidebarCollapsed.value"
      :conversations="app.conversations.value"
      :disabled="app.isSending.value"
      :delete-disabled="false"
      @delete-conversation="app.deleteConversation"
      @new-conversation="app.startFreshConversation"
      @open-settings="app.openSettings"
      @select-conversation="app.selectConversation"
      @toggle="app.toggleSidebar"
    />

    <main class="chat-stage">
      <header class="chat-header">
        <div class="header-actions">
          <button class="ghost-button action-btn" type="button" @click="app.toggleSidebar" title="历史会话">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
              <line x1="9" y1="3" x2="9" y2="21"></line>
            </svg>
          </button>
          <button class="ghost-button action-btn" type="button" :disabled="app.isSending.value" @click="app.startFreshConversation" title="新对话">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="12" y1="5" x2="12" y2="19"></line>
              <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
          </button>
          <button v-for="code in app.settings.value.quickEntries.home" :key="code"
            class="ghost-button action-btn" type="button" :disabled="app.isSending.value"
            :title="'快捷' + tasks[code]" :aria-label="'快捷' + tasks[code]" @click="app.quick.open(code)">
            <component :is="quickIcons[code]" :size="16" />
          </button>
        </div>

        <span class="chat-title">{{ currentTitle }}</span>
        
        <button class="ghost-button action-btn" type="button" @click="app.openSettings" title="全局设置">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="3"></circle>
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
          </svg>
        </button>
      </header>

      <div v-if="initializationError" class="error-banner" role="alert">{{ initializationError }}</div>
      <div v-if="app.environmentNotice.value" class="environment-banner" role="status">
        {{ app.environmentNotice.value }}
        <button v-if="app.temporary.value || app.canStartTemporary.value" type="button" class="environment-action"
          :disabled="app.isSending.value || app.isSavingSettings.value || app.recoveryStatus.value.scanning"
          @click="app.changeTemporaryMode">
          {{ app.temporary.value ? '退出临时模式' : '开启临时模式' }}
        </button>
      </div>
      <div v-if="app.lastError.value" class="error-banner" role="alert">
        <span class="error-banner-message">{{ app.lastError.value }}</span>
        <button
          aria-label="关闭错误提示"
          class="error-banner-close"
          title="关闭错误提示"
          type="button"
          @click="app.clearLastError"
        >
          ×
        </button>
      </div>

      <section
        v-if="app.messages.value.length"
        ref="messageListRef"
        class="message-list"
        @scroll.passive="handleMessageListScroll"
        @wheel.capture.passive="handleMessageListWheel"
      >
        <MessageBubble
          v-for="message in app.messages.value"
          :key="message.id"
          v-memo="[message, !app.isSending.value && app.retryableAssistantMessageId.value === message.id]"
          :can-retry="!app.isSending.value && app.retryableAssistantMessageId.value === message.id"
          :message="message"
          @retry="app.retryLastAssistantMessage"
        />
      </section>

      <section v-else class="empty-state">
        <div class="empty-content">
          <h2>今天想要问些什么？</h2>
          <div class="quick-prompts">
            <button
              v-for="item in quickPrompts"
              :key="item.label"
              class="prompt-btn"
              @click="applyQuickPrompt(item.prompt, item.autoSend)"
            >
              {{ item.label }}
            </button>
          </div>
        </div>
      </section>

      <button
        v-if="app.messages.value.length && showScrollToBottomButton"
        class="scroll-to-bottom-button"
        type="button"
        title="回到底部"
        @click="void scrollToBottom(true)"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 5v14"></path>
          <path d="m6 13 6 6 6-6"></path>
        </svg>
      </button>

      <div class="composer-container">
        <small v-if="app.historyImageNotice.value">当前模型无法读取历史图片，仅使用文字上下文。</small>
        <ChatComposer
          v-model="app.draftMessage.value"
          :attachments="app.pendingAttachments.value"
          :can-send="app.canSendMessage.value"
          :focus-position="composerFocusPosition"
          :focus-signal="composerFocusSignal"
          :is-sending="app.isSending.value"
          :placeholder="composerPlaceholder"
          :can-search="app.canSearch.value"
          :web-search="app.webSearch.value"
          @toggle-search="app.webSearch.value = !app.webSearch.value"
          :thinking-level="app.thinkingLevel.value"
          :thinking-options="app.thinkingOptions.value"
          :send-disabled="app.isSending.value"
          @add-images="app.addPendingImages"
          @remove-attachment="app.removePendingAttachment"
          @update-thinking-level="app.updateActiveThinkingLevel"
          @send="app.sendMessage"
          @stop="app.stopGenerating"
        >
          <template #actions>
            <ChatModelPicker
              :disabled="app.isSending.value"
              :current="app.activeChatConfig.value"
              :groups="groups"
              :recent="recent"
              @select="app.selectModel"
            />
          </template>
        </ChatComposer>
      </div>
    </main>
    </template>

    <SettingsPanel
      :error="app.settingsSaveError.value"
      :temporary="app.temporary.value"
      :is-browser-mode="app.isBrowserMode.value"
      :open="app.isSettingsOpen.value"
      :recovery="app.recoveryStatus.value"
      :saving="app.isSavingSettings.value"
      :settings="app.settings.value"
      :statistics="app.usageStatistics.value"
      :statistics-error="app.usageStatisticsError.value"
      @edit="app.applySettingsEdit"
      @recover="app.recoverHistory"
      @close="app.closeSettings"
      @save="app.saveSettings"
    />
  </div>
</template>
<style scoped src="./styles/app-shell.css"></style>
