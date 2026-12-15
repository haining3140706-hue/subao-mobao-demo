import { FolderOpen, ListTree, Palette, PenLine, SpellCheck, type LucideIcon } from 'lucide-react'
import type { StepId } from '@/types'

/** 五步流程的唯一文案来源：流程栏、首页进度、主按钮、缺项提示都从这里取 */
export interface StepMeta {
  id: StepId
  name: string
  desc: string
  /** 底部主按钮文案 */
  cta: string
  /** 未完成时说明还差什么 */
  todoHint: string
  icon: LucideIcon
}

export const STEP_META: StepMeta[] = [
  { id: 'materials', name: '素材整理', desc: '导入 · 分类 · 查重', cta: '完成整理，进入目录策划', todoHint: '请先导入至少一篇稿件', icon: FolderOpen },
  { id: 'outline', name: '目录策划', desc: 'AI 目录 · 篇目归属', cta: '确认目录，进入编纂', todoHint: '请先生成并确认目录结构与篇目归属', icon: ListTree },
  { id: 'compose', name: '章节编纂', desc: '按章编纂 · 全文编辑', cta: '提交智能审校', todoHint: '五章正文都还需要有内容', icon: PenLine },
  { id: 'proofread', name: '智能审校', desc: '审校报告 · 批注稿下载', cta: '进入作品制作', todoHint: '请先完成一轮智能审校', icon: SpellCheck },
  { id: 'produce', name: '作品制作', desc: '封面配图 · 有声 · 成果交付', cta: '打包下载全部成果', todoHint: '需选定封面并生成全部章节音频', icon: Palette },
]

export const STEP_ORDER: StepId[] = STEP_META.map((s) => s.id)

export const stepMetaOf = (id: StepId) => STEP_META.find((s) => s.id === id)!
export const stepName = (id: StepId) => stepMetaOf(id).name
export const stepIndex = (id: StepId) => STEP_ORDER.indexOf(id)

/** 某一步之前的所有步骤 */
export const stepsBefore = (id: StepId) => STEP_ORDER.slice(0, stepIndex(id))

export type StepState = 'todo' | 'doing' | 'done'

/**
 * 步骤状态机：侧栏、首页进度、底部主按钮三处共用同一份判定。
 * - done：完成条件已满足
 * - doing：当前步，或已走到但尚未满足条件
 * - todo：还没走到
 */
export function stepStateOf(id: StepId, current: StepId, completion: Record<StepId, boolean>): StepState {
  if (completion[id]) return 'done'
  return stepIndex(id) <= stepIndex(current) ? 'doing' : 'todo'
}

/** 前往某步之前，还缺哪几步 */
export const stepsMissing = (target: StepId, completion: Record<StepId, boolean>) =>
  stepsBefore(target).filter((s) => !completion[s])
