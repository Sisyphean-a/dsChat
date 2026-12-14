export const tasks = {
  'quick-translate': '翻译',
  'quick-polish': '润色',
  'quick-summary': '总结',
  'quick-explain': '解释',
} as const

export type Task = keyof typeof tasks
export const taskCodes = Object.keys(tasks) as Task[]
export interface QuickEntries {
  home: Task[]
  utools: Task[]
}

export function normalizeQuickEntries(entries?: Partial<QuickEntries>): QuickEntries {
  const { home, utools } = entries ?? {}
  return {
    home: Array.isArray(home) ? taskCodes.filter(code => home.includes(code)) : ['quick-translate'],
    utools: Array.isArray(utools) ? taskCodes.filter(code => utools.includes(code)) : [...taskCodes],
  }
}
