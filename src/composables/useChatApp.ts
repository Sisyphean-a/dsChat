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
  SessionDoc,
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
import { canActiveSettingsSearchWeb } from './chatAppToolSettings'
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
import { fetchHttpAdapter } from '../services/ai/httpAdapter'
import { defaultProviderAdapterRegistry } from '../services/ai/providerAdapter'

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
  const settingsIssue = ref('')
  const historyIssue = ref('')
  const sessionIssue = ref('')
  const syncIssue = ref('')
  const temporary = ref(false)
  const writeIssue = ref('')
  const pendingWrites = ref(0)
  const environmentNotice = computed(() => temporary.value
    ? '临时模式：对话和设置仅在当前窗口有效，不保存、不同步。'
    : [settingsIssue.value, historyIssue.value, sessionIssue.value, syncIssue.value, writeIssue.value].filter(Boolean).join('；') || null)
  let settingsReady = false
  let historyReady = false
  const readOnlyHistory = new Set<string>()
  let sessionReadable = false
  const composerFocusPosition = ref<'start' | 'end'>('end')
  const initialized = ref(false)
  const isBrowserMode = computed(() => !hasUtools())
  const activeChatConfig = computed(() => getActiveProviderSettings(settings.value))
  const quick = useQuickTask(settings, createProviderStream({
    httpAdapter: fetchHttpAdapter,
    providerAdapters: defaultProviderAdapterRegistry,
    onProviderUsage(provider, usage) {
      if (!temporary.value) void usageStore.recordProvider(provider, usage).catch(reportUsageError)
    },
  }), temporary)
  const canSendMessage = computed(() => {
    return Boolean(draftMessage.value.trim()) || pendingAttachments.value.length > 0
  })
  const preparing = ref(false)
  const locked = computed(() => preparing.value || isSending.value)
  const canStartTemporary = computed(() => initialized.value && !temporary.value
    && !pendingWrites.value && Boolean(settingsIssue.value || writeIssue.value))
  const canSearch = computed(() => canActiveSettingsSearchWeb(activeChatConfig.value, settings.value.toolSettings, settings.value.deepseek.apiKey))
  const webSearch = ref(canSearch.value)
  watch([
    () => activeChatConfig.value.configId,
    () => activeChatConfig.value.model,
    () => activeChatConfig.value.capabilities.protocol,
    () => activeChatConfig.value.baseUrl,
    canSearch,
  ], () => { webSearch.value = canSearch.value }, { flush: 'sync' })
  const requestSettings = computed(() => {
    const search = canSearch.value && webSearch.value
    const local = providerSupportsToolCalling(activeChatConfig.value)
    const { toolSettings } = settings.value
    const builtinTools = toolSettings.builtinTools
    const enabled = local && toolSettings.enabled && (search || builtinTools.currentTime.enabled || builtinTools.qwenImage.enabled
      || toolSettings.customTools.some(tool => tool.enabled))
    return {
      ...settings.value,
      requestWebSearch: search,
      toolSettings: { ...toolSettings, enabled, builtinTools: search ? builtinTools : {
        ...builtinTools, deepseekWeb: { enabled: false }, tavilySearch: { ...builtinTools.tavilySearch, enabled: false },
      } },
    }
  })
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
    async deleteConversationDoc(doc) {
      if (!temporary.value) await deleteConversationDoc(doc)
    },
    messages,
    saveConversation: async doc => {
      // 临时对话只合并到当前实例的会话列表，不经过本地或远端文档服务。
      if (temporary.value) return doc
      if (!settingsReady || readOnlyHistory.has(doc.id)) throw new Error('历史记录只读，无法保存对话。')
      pendingWrites.value++
      try {
        return await saveConversation(doc, error => {
          syncIssue.value = `有对话已保存到本机，但同步失败：${getErrorMessage(error, '存储不可用')}`
        })
      } catch (error) {
        writeIssue.value = '对话未能保存，请检查存储或开启临时模式。'
        throw error
      } finally {
        pendingWrites.value--
      }
    },
    saveSession: saveResumeRecord,
  })
  const replyLifecycle = createChatAppProduction({
    temporary,
    onProviderUsage(provider, usage) {
      if (!temporary.value) void usageStore.recordProvider(provider, usage).catch(reportUsageError)
    },
    onToolCall(name) {
      if (!temporary.value) void usageStore.recordTool(name).catch(reportUsageError)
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
      await saveResumeRecord({
        _id: SESSION_DOC_ID,
        type: 'session',
        currentConversationId: activeConversationId.value,
        lastOutAt: Date.now(),
      })
    },
  })

  async function initialize(): Promise<void> {
    await usageStore.initialize().catch(reportUsageError)
    try {
      settings.value = await loadSettings()
      settingsReady = true
    } catch (error) {
      settingsIssue.value = `设置读取失败，暂停正式对话和设置保存：${getErrorMessage(error, '存储不可用')}`
    }
    if (settingsReady) {
      try {
        syncQuickFeatures(settings.value.quickEntries.utools)
      } catch (error) {
        lastError.value = getErrorMessage(error, '同步 uTools 快捷入口失败。')
      }
    }
    await quick.initialize()
    applyAppearance({
      fontSize: settings.value.fontSize,
      theme: settings.value.theme,
    })
    try {
      conversations.value = await loadConversations({
        localOnly: !settingsReady,
        onIncomplete(error) {
          historyIssue.value = `历史不完整，已读记录仅供查看：${getErrorMessage(error, '加载失败')}`
        },
      })
      historyReady = !historyIssue.value
      if (!historyReady) {
        for (const conversation of conversations.value) readOnlyHistory.add(conversation.id)
      }
    } catch (error) {
      historyIssue.value = `历史对话暂不可用：${getErrorMessage(error, '读取失败')}`
    }
    if (settingsReady && historyReady) void scanHistory()

    if (isBrowserMode.value) {
      sessionReadable = settingsReady && historyReady
    } else {
      try {
        hostLifecycle.register()
      } catch (error) {
        lastError.value = getErrorMessage(error, '注册 uTools 事件失败。')
      }
      await restoreSession(true)
    }
    initialized.value = true
    await hostLifecycle.flushPendingEnter()
  }

  function changeTemporaryMode(): void {
    if (locked.value || isSavingSettings.value || quick.busy || isSettingsOpen.value) return
    if (temporary.value) {
      if (window.confirm('退出临时模式将清除本次临时对话和设置，并重新加载插件。确定退出？')) {
        window.location.reload()
      }
      return
    }
    if (!canStartTemporary.value || recoveryStatus.value.scanning) return
    if (!window.confirm('开启临时模式将切到空白对话，保留当前草稿和待发送附件。原历史不会带入，未保存的消息请先复制。临时内容不会保存或同步，关闭或重载后丢失。继续？')) return
    temporary.value = true
    quick.close()
    conversations.value = []
    const attachments = pendingAttachments.value
    startFreshConversation()
    pendingAttachments.value = attachments
    recoveryStatus.value = { ...EMPTY_RECOVERY_STATE }
    settingsSaveError.value = null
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
    const destination = replySource(target)
    if (previous && sameDestination(previous, destination)) return true
    return window.confirm(`将把当前会话的历史上下文发送至 ${target.label}（${destination.origin}），是否继续？`)
  }

  async function runReply(run: () => Promise<void>) {
    if (locked.value) return
    try {
      if (!temporary.value && (!settingsReady || (activeConversationId.value && readOnlyHistory.has(activeConversationId.value)))) {
        lastError.value = settingsReady ? '当前历史只读，请新建对话。草稿已保留。' : '设置未读取，正式对话暂不可发送，草稿已保留。'
        return
      }
      if (!getSendSettingsError(requestSettings.value) && !confirmDestination()) return
      preparing.value = true
      await run()
    } finally {
      preparing.value = false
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
    webSearch.value = canSearch.value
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

    webSearch.value = canSearch.value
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
    if (!temporary.value && (!settingsReady || readOnlyHistory.has(id))) {
      lastError.value = '历史记录只读，暂不能删除对话。'
      return
    }
    if (isSending.value && activeConversationId.value === id) {
      await replyLifecycle.stop()
    }

    try {
      await conversationPersistence.deleteConversation(id)
    } catch (error) {
      lastError.value = getErrorMessage(error, '删除对话失败。')
    }
  }

  // 恢复指针不是会话正文。读取失败时禁止覆盖，写入失败不否定已保存的正文。
  async function saveResumeRecord(session: SessionDoc): Promise<void> {
    if (temporary.value || !sessionReadable) return
    try {
      await saveSession(session)
      sessionIssue.value = ''
    } catch (error) {
      sessionIssue.value = `无法记录上次会话：${getErrorMessage(error, '保存失败')}`
    }
  }

  async function restoreSession(syncOnStartup = false): Promise<void> {
    if (temporary.value || !settingsReady || !historyReady || isBrowserMode.value) return
    try {
      const session = await loadSession(syncOnStartup)
      if (temporary.value) return
      sessionReadable = true
      sessionIssue.value = ''
      await applySession(session)
    } catch (error) {
      sessionReadable = false
      sessionIssue.value = `无法恢复上次会话：${getErrorMessage(error, '读取失败')}`
    }
  }

  async function applySession(session: SessionDoc | null): Promise<void> {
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
    if (activeConversationId.value !== conversation.id) webSearch.value = canSearch.value
    activeConversationId.value = conversation.id
    const restored = finalizeStreamingMessages(conversation.messages, INTERRUPTED_RESPONSE_MESSAGE)
    messages.value = cloneMessages(restored.messages)

    if (!restored.changed || !settingsReady || readOnlyHistory.has(conversation.id)) {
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
    if (temporary.value || !settingsReady || !historyReady || !hasUtools() || recoveryStatus.value.scanning) return
    // 扫描失败后的重试只重新检查，不代替用户确认导入。
    if (!recoveryStatus.value.availableConversations) return scanHistory()
    recoveryStatus.value = { ...recoveryStatus.value, scanning: true, error: null }
    try {
      const remote = await loadRemoteConversations()
      const result = mergeRecoveredConversations(conversations.value, remote)
      for (const conversation of result.changed) {
        await saveLocalDoc(conversation)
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
    if (temporary.value) return
    if (!settingsReady) throw new Error('原设置未读取，已阻止覆盖。请检查存储后重新打开。')
    pendingWrites.value++
    try {
      await saveSettingsDoc(next)
    } catch (error) {
      writeIssue.value = '设置保存未完成，请检查存储或开启临时模式。'
      throw error
    } finally {
      pendingWrites.value--
    }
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
    canStartTemporary,
    changeTemporaryMode,
    temporary,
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
    quick,
    transferQuick,
    openSettings: settingsActions.openSettings,
    pendingAttachments,
    pluginEnterSignal: hostLifecycle.enterSignal,
    recoverHistory,
    recoveryStatus,
    retryLastAssistantMessage: () => runReply(replyLifecycle.retry),
    retryableAssistantMessageId,
    thinkingLevel,
    thinkingOptions,
    webSearch,
    canSearch,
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
