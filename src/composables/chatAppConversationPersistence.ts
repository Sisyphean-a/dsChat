import type { Ref } from 'vue'
import { SESSION_DOC_ID } from '../constants/app'
import type { ActiveProviderSettings, ChatMessage, ConversationDoc, SessionDoc } from '../types/chat'
import { getErrorMessage } from './chatAppErrors'
import {
  buildConversationDoc,
  cloneConversationDoc,
  cloneMessages,
  sortConversations,
} from '../utils/chat'

interface ChatAppConversationPersistenceOptions {
  getActiveConfigId: () => string
  activeConversationId: Ref<string | null>
  conversations: Ref<ConversationDoc[]>
  deleteConversationDoc: (conversation: ConversationDoc) => Promise<void>
  messages: Ref<ChatMessage[]>
  saveConversation: (conversation: ConversationDoc) => Promise<ConversationDoc>
  saveSession: (session: SessionDoc) => Promise<void | SessionDoc>
}

export interface ChatAppConversationPersistenceActions {
  applyGeneratedConversationTitle: (conversationId: string, title: string) => Promise<void>
  deleteConversation: (conversationId: string) => Promise<void>
  persistConversation: (initialTitle?: string) => Promise<void>
  persistSession: (conversationId: string | null) => Promise<void>
}

export interface ConversationTitleManager {
  generate: (input: {
    conversationId: string
    firstMessageContent: string
    hasAttachments?: boolean
    settings: ActiveProviderSettings
  }) => void
}


export function createChatAppConversationPersistence(
  options: ChatAppConversationPersistenceOptions,
): ChatAppConversationPersistenceActions {
  const {
    getActiveConfigId,
    activeConversationId,
    conversations,
    deleteConversationDoc,
    messages,
    saveConversation,
    saveSession,
  } = options

  const conversationWriteLocks = new Map<string, Promise<void>>()

  async function persistConversation(initialTitle?: string): Promise<void> {
    if (!activeConversationId.value || !messages.value.length) {
      await persistSession(activeConversationId.value)
      return
    }

    const conversationId = activeConversationId.value
    const messageSnapshot = cloneMessages(messages.value)
    const configId = messageSnapshot.at(-1)?.source?.configId ?? getActiveConfigId()

    await runConversationWrite(conversationId, async () => {
      const existing = conversations.value.find((conversation) => conversation.id === conversationId)
      const doc = buildConversationDoc(conversationId, messageSnapshot, existing, configId)
      if (!existing && initialTitle) doc.title = initialTitle
      const saved = await saveConversation(doc)
      mergeConversation(saved)
      await persistSession(saved.id)
    })
  }

  async function applyGeneratedConversationTitle(
    conversationId: string,
    title: string,
  ): Promise<void> {
    await runConversationWrite(conversationId, async () => {
      const latest = conversations.value.find((conversation) => conversation.id === conversationId)
      if (!latest || latest.title === title) {
        return
      }

      const saved = await saveConversation({
        ...cloneConversationDoc(latest),
        title,
      })
      mergeConversation(saved)
    })
  }

  async function deleteConversation(conversationId: string): Promise<void> {
    await runConversationWrite(conversationId, async () => {
      const target = conversations.value.find((conversation) => conversation.id === conversationId)
      if (!target) {
        return
      }

      await deleteConversationDoc(cloneConversationDoc(target))
      conversations.value = conversations.value.filter((conversation) => conversation.id !== conversationId)

      if (activeConversationId.value !== conversationId) {
        return
      }

      activeConversationId.value = null
      messages.value = []
      await persistSession(null)
    })
  }

  async function persistSession(conversationId: string | null): Promise<void> {
    const session: SessionDoc = {
      _id: SESSION_DOC_ID,
      type: 'session',
      currentConversationId: conversationId,
      lastOutAt: null,
    }

    await saveSession(session)
  }

  function mergeConversation(savedConversation: ConversationDoc): void {
    conversations.value = sortConversations([
      savedConversation,
      ...conversations.value.filter((conversation) => conversation.id !== savedConversation.id),
    ])
  }

  function runConversationWrite<T>(
    conversationId: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    const previous = conversationWriteLocks.get(conversationId) ?? Promise.resolve()
    let release: () => void = () => {}
    const current = new Promise<void>((resolve) => {
      release = resolve
    })
    const nextLock = previous.catch(() => undefined).then(() => current)

    conversationWriteLocks.set(conversationId, nextLock)

    return previous.catch(() => undefined).then(async () => {
      try {
        return await operation()
      } finally {
        release()
        if (conversationWriteLocks.get(conversationId) === nextLock) {
          conversationWriteLocks.delete(conversationId)
        }
      }
    })
  }

  return {
    applyGeneratedConversationTitle,
    deleteConversation,
    persistConversation,
    persistSession,
  }
}

export function createConversationTitleManager(options: {
  conversations: Ref<ConversationDoc[]>
  lastError: Ref<string | null>
  persistence: ChatAppConversationPersistenceActions
  requestTitle: (settings: ActiveProviderSettings, input: {
    content: string
    hasAttachments?: boolean
  }) => Promise<string>
}): ConversationTitleManager {
  return {
    generate(input) {
      void generateTitle(options, input)
    },
  }
}

async function generateTitle(
  options: {
    conversations: Ref<ConversationDoc[]>
    lastError: Ref<string | null>
    persistence: ChatAppConversationPersistenceActions
    requestTitle: (settings: ActiveProviderSettings, input: {
      content: string
      hasAttachments?: boolean
    }) => Promise<string>
  },
  input: {
    conversationId: string
    firstMessageContent: string
    hasAttachments?: boolean
    settings: ActiveProviderSettings
  },
): Promise<void> {
  try {
    const title = await options.requestTitle(input.settings, {
      content: input.firstMessageContent,
      hasAttachments: input.hasAttachments,
    })
    if (!hasConversation(options.conversations.value, input.conversationId)) {
      return
    }
    await options.persistence.applyGeneratedConversationTitle(input.conversationId, title)
  } catch (error) {
    if (hasConversation(options.conversations.value, input.conversationId)) {
      options.lastError.value = getErrorMessage(error, '会话标题生成失败。')
    }
  }
}

function hasConversation(conversations: ConversationDoc[], conversationId: string): boolean {
  return conversations.some((conversation) => conversation.id === conversationId)
}
