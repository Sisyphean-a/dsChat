import type { UsageObserver } from '../services/usageStatistics'
import type { Ref } from 'vue'
import type { ActiveProviderSettings, ChatMessage, ConversationDoc, MessageAttachment, SettingsForm } from '../types/chat'
import { createConversationTitleRequester } from '../services/conversationTitle'
import { createProviderCompletion } from '../services/ai/providerCompletion'
import { fetchHttpAdapter } from '../services/ai/httpAdapter'
import { defaultProviderAdapterRegistry } from '../services/ai/providerAdapter'
import { messageMapping } from '../services/ai/messageMapping'
import { createProviderStream } from '../services/ai/providerStream'
import { createToolOrchestrator } from '../services/ai/toolOrchestrator'
import { getTurnTools } from '../services/tools/toolRegistry'
import { createConversationTitleManager, type ChatAppConversationPersistenceActions } from './chatAppConversationPersistence'
import { createReplyLifecycle, type ReplyLifecycle } from './chatAppReplyLifecycle'

interface ChatAppProductionOptions extends UsageObserver {
  activeConversationId: Ref<string | null>
  conversationPersistence: ChatAppConversationPersistenceActions
  conversations: Ref<ConversationDoc[]>
  draftMessage: Ref<string>
  interruptedResponseMessage: string
  isSending: Ref<boolean>
  lastError: Ref<string | null>
  messages: Ref<ChatMessage[]>
  openSettings: () => void
  pendingAttachments: Ref<MessageAttachment[]>
  resolveMemorySection?: (query: string) => Promise<string>
  onTurnCompleted?: (conversationId: string, settings: ActiveProviderSettings) => void
  settings: Ref<SettingsForm>
  stoppedResponseMessage: string
}

export function createChatAppProduction(options: ChatAppProductionOptions): ReplyLifecycle {
  const providerStream = createProviderStream({
    onProviderUsage: options.onProviderUsage,
    httpAdapter: fetchHttpAdapter,
    providerAdapters: defaultProviderAdapterRegistry,
  })
  const completion = createProviderCompletion({
    onProviderUsage: options.onProviderUsage,
    httpAdapter: fetchHttpAdapter,
    providerAdapters: defaultProviderAdapterRegistry,
  })
  const titleRequester = createConversationTitleRequester(completion)
  const toolOrchestrator = createToolOrchestrator({
    onToolCall: options.onToolCall,
    messageMapping,
    providerStream,
  })
  const titleManager = createConversationTitleManager({
    conversations: options.conversations,
    lastError: options.lastError,
    persistence: options.conversationPersistence,
    requestTitle: titleRequester.request,
  })
  let activeAbortController: AbortController | null = null

  return createReplyLifecycle({
    activeConversationId: options.activeConversationId,
    draftMessage: options.draftMessage,
    getAbortController: () => activeAbortController,
    interruptedResponseMessage: options.interruptedResponseMessage,
    isSending: options.isSending,
    lastError: options.lastError,
    messages: options.messages,
    messageMapping,
    notifyNewConversation(conversationId, firstMessageContent, settings, hasAttachments) {
      titleManager.generate({ conversationId, firstMessageContent, hasAttachments, settings })
    },
    openSettings: options.openSettings,
    pendingAttachments: options.pendingAttachments,
    persistConversation: options.conversationPersistence.persistConversation,
    providerStream,
    resolveMemorySection: options.resolveMemorySection,
    resolveTools: getTurnTools,
    onTurnCompleted: options.onTurnCompleted,
    setAbortController(controller) {
      activeAbortController = controller
    },
    settings: options.settings,
    stoppedResponseMessage: options.stoppedResponseMessage,
    toolOrchestrator,
  })

}
