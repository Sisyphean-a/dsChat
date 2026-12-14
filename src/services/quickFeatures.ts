import { taskCodes, tasks, type Task } from '../constants/quickTasks'

export function syncQuickFeatures(enabled: Task[]): void {
  const host = typeof window === 'undefined' ? undefined : window.utools
  if (!host) return
  if (!host.getFeatures || !host.setFeature || !host.removeFeature) {
    throw new Error('当前 uTools 不支持动态快捷入口，请升级 uTools。')
  }
  const registered = new Set(host.getFeatures().map(feature => feature.code))
  for (const code of taskCodes) {
    if (registered.has(code) === enabled.includes(code)) continue
    const label = `AI ${tasks[code]}`
    if (enabled.includes(code)) {
      // 部分 uTools 客户端校验 explain，不能只传文档中的 description。
      host.setFeature({ code, explain: label, description: label, cmds: [
        ...(code === 'quick-translate' ? [label] : []),
        { type: 'over', label },
      ] })
    } else if (!host.removeFeature(code)) {
      throw new Error(`未能移除 uTools 入口「${label}」，请重新保存设置。`)
    }
  }
}
