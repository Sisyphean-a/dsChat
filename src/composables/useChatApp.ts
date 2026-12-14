import { computed, ref, watch } from 'vue'
import { createUsageStatisticsStore, type UsageStatistics } from '../services/usageStatistics'
import {
  DEFAULT_SETTINGS,
  INTERRUPTED_RESPONSE_MESSAGE,
  SESSION_DOC_ID,
  STOPPED_RESPONSE_MESSAGE,
} from '../constants/app'
import { applyAppearance } from '../services/theme'
import {
  deleteConversation as deleteConversationDoc,
  hasUtools,
  loadConversations,
  loadRemoteConversations,
  loadSession,
  loadSettings,
  saveConversation,
  saveSession,
  saveSettings as saveSettingsDoc,
} from '../services/utools'
import { saveLocalDoc } from '../services/localDocStorage'
import {
  EMPTY_RECOVERY_STATE,
  mergeRecoveredConversations,
  type ConversationRecoveryState,
} from '../services/conversationRecovery'
import type {
  ChatMessage,
  ConversationDoc,
  MessageAttachment,
  SettingsForm,
  ThinkingLevel,
} from '../types/chat'
import { shouldResetConversation } from '../utils/session'
import { buildConversationTitle, createConversationId, cloneMessages, sortConversations } from '../utils/chat'
import { resolveComposerCommand } from '../utils/composerCommands'
import { formatAskDsDraft } from '../utils/askDsPayload'
import { preparePendingImages } from './chatAppAttachments'
import { finalizeStreamingMessages } from './chatAppMessages'
import { createChatAppConversationPersistence } from './chatAppConversationPersistence'
import { getErrorMessage } from './chatAppErrors'
import { tasks, type Task } from '../constants/quickTasks'
import { syncQuickFeatures } from '../services/quickFeatures'
import { useQuickTask } from './useQuickTask'
import { createProviderStream } from '../services/ai/providerStream'
import { modelGroups, replySource, sameDestination, withModel, type ModelChoice } from './modelSelection'
import { getToolSettingsError } from './chatAppToolSettings'
import { providerSupportsImageInput, providerSupportsToolCalling } from '../constants/providerCapabilities'
import { getThinkingOptions } from '../constants/thinking'
import { createChatAppProduction } from './chatAppProduction'
import { createChatAppSettingsActions } from './chatAppSettingsActions'
import { createUtoolsHostLifecycle } from './utoolsHostLifecycle'
import {
  getActiveProviderSettings,
  getSendSettingsError,
  normalizeSettings,
} from './chatAppSettings'
import { resolveRetryableAssistantReply } from './chatAppRetry'
import { createProviderCompletion } from '../services/ai/providerCompletion'
import { fetchHttpAdapter } from '../services/ai/httpAdapter'
import { defaultProviderAdapterRegistry } from '../services/ai/providerAdapter'
import { createMemoryStore } from './useMemory'

export function useChatApp() {
  const settings = ref<SettingsForm>(structuredClone(DEFAULT_SETTINGS))
  const usageStatistics = ref<UsageStatistics | null>(null)
  const usageStatisticsError = ref<string | null>(null)
  const usageStore = createUsageStatisticsStore({
    onChange: value => { usageStatistics.value = value },
  })
  function reportUsageError(error: unknown): void {
    usageStatisticsError.value = getErrorMessage(error, '使用统计保存失败。')
  }
  const conversations = ref<ConversationDoc[]>([])
  const recoveryStatus = ref<ConversationRecoveryState>({ ...EMPTY_RECOVERY_STATE })
  const activeConversationId = ref<string | null>(null)
  const messages = ref<ChatMessage[]>([])
  const draftMessage = ref('')
  const pendingAttachments = ref<MessageAttachment[]>([])
  const isSettingsOpen = ref(false)
  const isSidebarCollapsed = ref(true)
  const isSending = ref(false)
  const isSavingSettings = ref(false)
  const lastError = ref<string | null>(null)
  const settingsSaveError = ref<string | null>(null)
  const environmentNotice = ref<string | null>(null)
  const composerFocusPosition = ref<'start' | 'end'>('end')
  const initialized = ref(false)
  const isBrowserMode = computed(() => !hasUtools())
  const activeChatConfig = computed(() => getActiveProviderSettings(settings.value))
  const quick = useQuickTask(settings, createProviderStream({
    httpAdapter: fetchHttpAdapter,
    providerAdapters: defaultProviderAdapterRegistry,
    onProviderUsage(provider, usage) {
      void usageStore.recordProvider(provider, usage).catch(reportUsageError)
    },
  }))
  const canSendMessage = computed(() => {
    return Boolean(draftMessage.value.trim()) || pendingAttachments.value.length > 0
  })
  const preparing = ref(false)
  const locked = computed(() => preparing.value || isSending.value)
  const withoutTools = ref(false)
  const requestSettings = computed(() => withoutTools.value
    ? { ...settings.value, toolSettings: { ...settings.value.toolSettings, enabled: false } }
    : settings.value)
  const thinkingOptions = computed(() => {
    return getThinkingOptions(activeChatConfig.value.provider, activeChatConfig.value)
  })
  const thinkingLevel = computed(() => activeChatConfig.value.reasoningLevel)
  const retryableAssistantMessageId = computed(() => {
    return resolveRetryableAssistantReply(messages.value)?.assistantId ?? null
  })

  const settingsActions = createChatAppSettingsActions({
    applyAppearance,
    isSavingSettings,
    isSettingsOpen,
    isSidebarCollapsed,
    lastError,
    settingsSaveError,
    saveSettings: persistSettings,
    settings,
  })

  const conversationPersistence = createChatAppConversationPersistence({
    getActiveConfigId: () => settings.value.activeConfigId,
    activeConversationId,
    conversations,
    deleteConversationDoc,
    messages,
    saveConversation,
    saveSession,
  })
  const memory = createMemoryStore({
    settings,
    conversations,
    completion: createProviderCompletion({
      httpAdapter: fetchHttpAdapter,
      providerAdapters: defaultProviderAdapterRegistry,
    }),
    resolveActiveSettings: () => getActiveProviderSettings(settings.value),
  })
  watch(() => settings.value.memory.enabled, () => memory.applySettings())
  const pendingMemoryTurns = computed(() => {
    const conversationId = activeConversationId.value
    if (!conversationId) return 0
    const conversation = conversations.value.find((item) => item.id === conversationId)
    if (!conversation) return 0
    const observedId = memory.observed.value[conversationId]
    const index = observedId
      ? conversation.messages.findIndex((message) => message.id === observedId)
      : -1
    return conversation.messages.slice(index + 1).filter((message) => message.role === 'user').length
  })
  async function observeMemoryNow(): Promise<void> {
    const conversationId = activeConversationId.value
    if (!conversationId || !confirmDestination()) return
    await memory.observeTurn(conversationId, { force: true })
  }

  const replyLifecycle = createChatAppProduction({
    onProviderUsage(provider, usage) {
      void usageStore.recordProvider(provider, usage).catch(reportUsageError)
    },
    onToolCall(name) {
      void usageStore.recordTool(name).catch(reportUsageError)
    },
    activeConversationId,
    conversationPersistence,
    conversations,
    draftMessage,
    interruptedResponseMessage: INTERRUPTED_RESPONSE_MESSAGE,
    isSending,
    lastError,
    messages,
    openSettings: settingsActions.openSettings,
    pendingAttachments,
    resolveMemorySection: (query) => memory.buildPromptSection(query),
    onTurnCompleted: (conversationId, settings) => {
      void memory.observeTurn(conversationId, { settings })
    },
    settings: requestSettings,
    stoppedResponseMessage: STOPPED_RESPONSE_MESSAGE,
  })

  const hostLifecycle = createUtoolsHostLifecycle({
    isReady: () => initialized.value,
    async onEnter(payload) {
      if (Object.hasOwn(tasks, payload.code)) {
        if (locked.value || !settings.value.quickEntries.utools.includes(payload.code as Task)) return
        settingsActions.closeSettings()
        quick.open(payload.code as Task, payload.type === 'over' && typeof payload.payload === 'string' ? payload.payload : '')
        return
      }
      quick.close()
      await restoreSession()
      const draft = formatAskDsDraft(payload)
      if (draft !== null) {
        draftMessage.value = draft
      }
      composerFocusPosition.value = draft === null ? 'end' : 'start'
    },
    async onOut() {
      quick.close()
      await replyLifecycle.interrupt(INTERRUPTED_RESPONSE_MESSAGE)
      await saveSession({
        _id: SESSION_DOC_ID,
        type: 'session',
        currentConversationId: activeConversationId.value,
        lastOutAt: Date.now(),
      })
    },
  })

  async function initialize(): Promise<void> {
    await usageStore.initialize().catch(reportUsageError)
    settings.value = await loadSettings()
    try {
      syncQuickFeatures(settings.value.quickEntries.utools)
    } catch (error) {
      lastError.value = getErrorMessage(error, '同步 uTools 快捷入口失败。')
    }
    await quick.initialize()
    applyAppearance({
      fontSize: settings.value.fontSize,
      theme: settings.value.theme,
    })
    conversations.value = await loadConversations()
    void scanHistory().catch(() => {})
    messages.value = []
    pendingAttachments.value = []
    isSending.value = false
    await memory.initialize().catch(() => {})
    memory.applySettings()

    if (isBrowserMode.value) {
      // environmentNotice.value = '当前为浏览器预览模式：使用浏览器本地存储保存设置与对话，不接入 uTools 数据库。'
      initialized.value = true
      return
    }

    hostLifecycle.register()
    await restoreSession()
    initialized.value = true
    await hostLifecycle.flushPendingEnter()
  }

  async function sendMessage(): Promise<void> {
    const command = pendingAttachments.value.length
      ? null
      : resolveComposerCommand(draftMessage.value)
    if (command?.type === 'new-conversation') {
      draftMessage.value = ''
      startFreshConversation()
      return
    }

    await runReply(replyLifecycle.send)
  }

  function confirmDestination(): boolean {
    const target = activeChatConfig.value
    if (!messages.value.length) return true
    const previous = messages.value.at(-1)?.source
    if (!URL.canParse(target.baseUrl)) {
      lastError.value = '请检查当前模型的服务地址。'
      return false
    }
    const destination = replySource(target)
    if (previous && sameDestination(previous, destination)) return true
    return window.confirm(`将把当前会话的历史上下文发送至 ${target.label}（${destination.origin}），是否继续？`)
  }

  async function runReply(run: () => Promise<void>) {
    if (locked.value) return
    const target = activeChatConfig.value
    const toolError = getToolSettingsError(target, settings.value.toolSettings, settings.value.deepseek.apiKey)
    const unsupported = Boolean(toolError) && !providerSupportsToolCalling(target)
    if (unsupported && !window.confirm(`${toolError}\n本轮关闭本地工具继续？原生联网按模型设置执行。`)) return
    withoutTools.value = unsupported
    try {
      if (!getSendSettingsError(requestSettings.value) && !confirmDestination()) return
      preparing.value = true
      await run()
    } finally {
      preparing.value = false
      withoutTools.value = false
    }
  }

  async function transferQuick() {
    const result = quick.result
    const source = result?.at(-1)?.source
    if (!result || !source || locked.value) return
    if ((draftMessage.value || pendingAttachments.value.length)
      && !window.confirm('转入新对话将清空未发送的草稿与附件，是否继续？')) return
    const id = createConversationId()
    const previousId = activeConversationId.value
    const previousMessages = messages.value
    preparing.value = true
    activeConversationId.value = id
    messages.value = cloneMessages(result)
    try {
      await conversationPersistence.persistConversation(buildConversationTitle(result))
      settings.value = withModel(settings.value, source)
      draftMessage.value = ''
      pendingAttachments.value = []
      clearLastError()
      quick.close()
    } catch (error) {
      if (conversations.value.some(item => item.id === id)) {
        quick.close()
        lastError.value = getErrorMessage(error, '对话已保存，但未能更新恢复记录。')
        return
      }
      activeConversationId.value = previousId
      messages.value = previousMessages
      quick.error = getErrorMessage(error, '转入对话失败。')
    } finally {
      preparing.value = false
    }
  }

  function clearLastError(): void {
    lastError.value = null
  }

  function startFreshConversation(): void {
    if (isSending.value) {
      return
    }

    activeConversationId.value = null
    messages.value = []
    pendingAttachments.value = []
    clearLastError()
  }

  function selectConversation(id: string): void {
    if (isSending.value) {
      return
    }

    const target = conversations.value.find((conversation) => conversation.id === id)
    if (!target) {
      return
    }

    pendingAttachments.value = []
    void activateConversation(target)
  }

  async function addPendingImages(files: File[]): Promise<void> {
    const prepared = await preparePendingImages({
      files,
      pendingAttachments: pendingAttachments.value,
    })
    pendingAttachments.value = prepared.nextAttachments
    lastError.value = prepared.error
  }

  function removePendingAttachment(id: string): void {
    pendingAttachments.value = pendingAttachments.value.filter((item) => item.id !== id)
  }

  function selectModel(choice: ModelChoice): void {
    if (locked.value) return
    settings.value = withModel(settings.value, choice)
    void persistPreferenceChange()
  }

  const historyImageNotice = computed(() => !providerSupportsImageInput(activeChatConfig.value)
    && messages.value.some(message => message.attachments?.length))

  function updateActiveThinkingLevel(level: ThinkingLevel): void {
    settingsActions.updateActiveThinkingLevel(level)
    void persistPreferenceChange()
  }

  async function deleteConversation(id: string): Promise<void> {
    if (isSending.value && activeConversationId.value === id) {
      await replyLifecycle.stop()
    }

    await conversationPersistence.deleteConversation(id)
  }

  async function restoreSession(): Promise<void> {
    const session = await loadSession()
    if (!session) {
      return
    }

    if (shouldResetConversation(
      session.lastOutAt,
      Date.now(),
      settings.value.utoolsSessionIdleTimeoutMinutes * 60_000,
    )) {
      startFreshConversation()
      await conversationPersistence.persistSession(null)
      return
    }

    if (!session.currentConversationId) {
      return
    }

    const target = conversations.value.find((conversation) => conversation.id === session.currentConversationId)
    if (!target) {
      return
    }

    await activateConversation(target)
  }

  async function activateConversation(conversation: ConversationDoc): Promise<void> {
    const conversationConfigId = resolveConversationConfigId(conversation)
    if (conversationConfigId && settings.value.activeConfigId !== conversationConfigId) {
      settingsActions.selectActiveConfig(conversationConfigId)
    }

    const source = conversation.messages.at(-1)?.source
    if (source && source.configId === conversationConfigId
      && modelGroups(settings.value).some(group => group.configId === source.configId && group.models.includes(source.model))) {
      settings.value = withModel(settings.value, source)
    }
    activeConversationId.value = conversation.id
    const restored = finalizeStreamingMessages(conversation.messages, INTERRUPTED_RESPONSE_MESSAGE)
    messages.value = cloneMessages(restored.messages)

    if (!restored.changed) {
      return
    }

    try {
      await conversationPersistence.persistConversation()
    } catch (error) {
      lastError.value = getErrorMessage(error, '会话记录修复失败。')
    }
  }

  async function scanHistory(): Promise<void> {
    if (!hasUtools()) return
    recoveryStatus.value = { ...recoveryStatus.value, scanning: true, error: null }
    try {
      const remote = await loadRemoteConversations()
      const result = mergeRecoveredConversations(conversations.value, remote)
      recoveryStatus.value = {
        ...recoveryStatus.value,
        scanning: false,
        availableConversations: result.recoveredConversations,
        availableMessages: result.recoveredMessages,
      }
    } catch (error) {
      recoveryStatus.value = {
        ...recoveryStatus.value,
        scanning: false,
        error: getErrorMessage(error, '检查历史记录失败。'),
      }
    }
  }

  async function recoverHistory(): Promise<void> {
    if (!hasUtools()) return
    recoveryStatus.value = { ...recoveryStatus.value, scanning: true, error: null }
    try {
      const remote = await loadRemoteConversations()
      const result = mergeRecoveredConversations(conversations.value, remote)
      const previousSizes = new Map(conversations.value.map((item) => [item.id, item.messages.length]))
      for (const conversation of result.conversations) {
        const previousSize = previousSizes.get(conversation.id)
        if (previousSize === undefined || previousSize < conversation.messages.length) {
          await saveLocalDoc(conversation)
        }
      }
      conversations.value = sortConversations(result.conversations)
      recoveryStatus.value = {
        scanning: false,
        availableConversations: 0,
        availableMessages: 0,
        recoveredConversations: result.recoveredConversations,
        recoveredMessages: result.recoveredMessages,
        error: null,
      }
    } catch (error) {
      recoveryStatus.value = {
        ...recoveryStatus.value,
        scanning: false,
        error: getErrorMessage(error, '恢复历史记录失败。'),
      }
    }
  }

  function saveSettingsAction(): Promise<void> {
    return settingsActions.saveSettingsAction()
  }

  async function persistSettings(next: SettingsForm): Promise<void> {
    await saveSettingsDoc(next)
    syncQuickFeatures(next.quickEntries.utools)
  }

  async function persistPreferenceChange(): Promise<void> {
    try {
      const normalizedSettings = getNormalizedSettings()
      settings.value = normalizedSettings
      await persistSettings(normalizedSettings)
      lastError.value = null
    } catch (error) {
      lastError.value = getErrorMessage(error, '设置保存失败。')
    }
  }

  function getNormalizedSettings(): SettingsForm {
    return normalizeSettings(settings.value)
  }

  function resolveConversationConfigId(conversation: ConversationDoc): string | null {
    const configId = conversation.configId?.trim()
    if (!configId) {
      return null
    }

    if (configId === 'deepseek') {
      return configId
    }

    return settings.value.customModels.some((item) => item.id === configId) ? configId : null
  }

  return {
    activeChatConfig,
    activeConversationId,
    addPendingImages,
    applySettingsEdit: settingsActions.applySettingsEdit,
    canSendMessage,
    clearLastError,
    closeSettings: settingsActions.closeSettings,
    composerFocusPosition,
    conversations,
    deleteConversation,
    draftMessage,
    environmentNotice,
    initialize,
    isBrowserMode,
    isSavingSettings,
    isSending: locked,
    historyImageNotice,
    isSettingsOpen,
    isSidebarCollapsed,
    lastError,
    messages,
    memory,
    quick,
    transferQuick,
    openSettings: settingsActions.openSettings,
    pendingAttachments,
    pendingMemoryTurns,
    observeMemoryNow,
    pluginEnterSignal: hostLifecycle.enterSignal,
    recoverHistory,
    recoveryStatus,
    retryLastAssistantMessage: () => runReply(replyLifecycle.retry),
    retryableAssistantMessageId,
    thinkingLevel,
    thinkingOptions,
    removePendingAttachment,
    saveSettings: saveSettingsAction,
    settingsSaveError,
    selectModel,
    selectConversation,
    sendMessage,
    settings,
    stopGenerating: replyLifecycle.stop,
    startFreshConversation,
    toggleSidebar: settingsActions.toggleSidebar,
    updateActiveThinkingLevel,
    usageStatistics,
    usageStatisticsError,
  }
}
