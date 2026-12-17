import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Sparkles, Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight,
  ChevronDown, Download, History, Save, X, Loader2, Check, Undo2,
  Wand2, FileSignature, BookOpen, ChevronRight, Settings2, RefreshCw,
  Trash2, FastForward, AlertTriangle, CornerDownRight,
} from 'lucide-react'
import { useDemo } from '@/store/demo'
import type { ComposeMode } from '@/types'
import { composeModeMeta } from '@/data/composeModes'
import Modal from '@/components/Modal'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const aiActionsByMode: Record<ComposeMode, string[]> = {
  original: ['润色', '缩写', '要点提炼', '自定义改写'],
  assist: ['自定义改写', '润色', '扩写', '缩写', '修改风格', '修改口吻', '要点提炼'],
  create: ['自定义改写', '润色', '扩写', '缩写', '修改风格', '修改口吻', '要点提炼'],
}

const slashCommandsByMode: Record<ComposeMode, { name: string; desc: string }[]> = {
  original: [
    { name: '润色本段', desc: '优化语言，不改动事实信息' },
    { name: '精简重复', desc: '合并重复表述，压缩冗余' },
    { name: '要点提炼', desc: '提炼本段事实要点清单' },
  ],
  assist: [
    { name: '智能续写', desc: '基于上文续写一段，保持原有文气' },
    { name: '生成章节导读', desc: '为本章生成 100 字左右导读' },
    { name: '润色本段', desc: '优化语言，不改动事实信息' },
    { name: '精简重复', desc: '合并重复表述，压缩冗余' },
    { name: '要点提炼', desc: '提炼本段事实要点清单' },
  ],
  create: [
    { name: '智能续写', desc: '基于上文续写一段，保持原有文气' },
    { name: '生成本章初稿', desc: '基于大纲梗概起草本章正文' },
    { name: '生成章节导读', desc: '为本章生成 100 字左右导读' },
    { name: '润色本段', desc: '优化语言，不改动事实信息' },
    { name: '要点提炼', desc: '提炼本段事实要点清单' },
  ],
}

const fallbackAiResults: Record<string, string> = {
  润色: '这条古巷，八百年前就躺在《平江图》上；八百年后，它仍醒得比整个城市都早。',
  扩写: '这条八百年前就躺在《平江图》上的古巷，醒得比整个城市都早。河水还是宋代的走向，石桥还是明清的式样，而巷子里的人家，已经在晨光里生起了新一天的炉火。',
  缩写: '八百年古巷，醒得比城市早。',
  自定义改写: '这条八百年前就躺在《平江图》上的古巷，醒得比整个城市都早。',
  修改风格: '若说苏州城是一册宋版书，平江路便是其中被摩挲得发亮的插页——八百年来，它总醒得比整座城更早一些。',
  修改口吻: '你知道吗？这条躺在《平江图》上八百年的古巷，每天醒得比整个苏州城都要早。',
  要点提炼: '· 平江路历史可追溯至宋代《平江图》\n· 清晨是古巷一天中最有生活气息的时刻\n· 核心意象：雾、摇橹声、鸟鸣',
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

interface Props {
  chapterId: string
  onChapterChange: (id: string) => void
  mode: ComposeMode
  onBackToOutline: () => void
}

export default function Compose({ chapterId, onChapterChange, mode, onBackToOutline }: Props) {
  const aiActions = aiActionsByMode[mode]
  const slashCommands = slashCommandsByMode[mode]
  const [wordCount, setWordCount] = useState(0)
  const [blockStyle, setBlockStyle] = useState('正文（默认）')
  const [styleOpen, setStyleOpen] = useState(false)
  const [fontSize, setFontSize] = useState('16')
  const [formats, setFormats] = useState({ b: false, i: false, u: false })
  const [writing, setWriting] = useState<'idle' | 'running' | 'done'>('idle')
  const [slashBusy, setSlashBusy] = useState(false)
  const editorRef = useRef<HTMLDivElement>(null)

  const [floatPos, setFloatPos] = useState<{ x: number; y: number; above: boolean } | null>(null)
  const [selText, setSelText] = useState('')
  const selRange = useRef<Range | null>(null)
  const slashRange = useRef<Range | null>(null)
  const [aiState, setAiState] = useState<'menu' | 'custom' | 'running' | 'result'>('menu')
  const [aiAction, setAiAction] = useState('')
  const [customPrompt, setCustomPrompt] = useState('')
  const [aiResultText, setAiResultText] = useState('')
  const [slashPos, setSlashPos] = useState<{ x: number; y: number } | null>(null)
  const [versionsOpen, setVersionsOpen] = useState(false)
  const [missingArticle, setMissingArticle] = useState<{ title: string; date: string; words: number } | null>(null)
  const writeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const draftAbortRef = useRef<AbortController | null>(null)
  const aiTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastSyncedKey = useRef('')

  const {
    backendConnected, loadingWork, activeWorkId, workTitle, chaptersList, content, setContent, versions, materialPool,
    saveVersion: pushVersion, restoreVersion, runAiCompose, showToast,
  } = useDemo()

  const activeChapter = chaptersList.find((c) => c.id === chapterId)
  const nextChapter = chaptersList[chaptersList.findIndex((c) => c.id === chapterId) + 1]

  const updateCount = useCallback(() => {
    const text = editorRef.current?.innerText ?? ''
    setWordCount(text.replace(/\s/g, '').length)
  }, [])

  const commit = useCallback(() => {
    const html = editorRef.current?.innerHTML
    if (html !== undefined) setContent(chapterId, html)
    updateCount()
  }, [chapterId, setContent, updateCount])

  useEffect(() => {
    return () => {
      if (writeTimer.current) clearTimeout(writeTimer.current)
      if (aiTimer.current) clearTimeout(aiTimer.current)
      draftAbortRef.current?.abort()
    }
  }, [])

  // 切章、切作品或刷新后异步拉取完成时，准确回填编辑器正文（不打断正在输入的光标）
  const chapterHtml = content[chapterId] ?? ''
  useEffect(() => {
    const el = editorRef.current
    if (!el) return
    const key = `${activeWorkId ?? 'local'}:${chapterId}`
    const isFocused = document.activeElement === el
    const currentText = el.innerText.trim()
    const needsHydrate =
      lastSyncedKey.current !== key ||
      (!isFocused && (currentText === '' || currentText === '（本章待编纂）') && chapterHtml.trim().length > 0)

    if (needsHydrate) {
      el.innerHTML = chapterHtml || '<p>（本章待编纂）</p>'
      lastSyncedKey.current = key
      updateCount()
    }
  }, [activeWorkId, chapterId, chapterHtml, loadingWork, updateCount])

  const selectChapter = (id: string) => {
    setWriting('idle')
    setMissingArticle(null)
    setFloatPos(null)
    setSlashPos(null)
    onChapterChange(id)
  }

  useEffect(() => {
    const syncFormats = () => {
      const sel = window.getSelection()
      if (!sel || !editorRef.current?.contains(sel.anchorNode)) return
      setFormats({
        b: document.queryCommandState('bold'),
        i: document.queryCommandState('italic'),
        u: document.queryCommandState('underline'),
      })
    }
    document.addEventListener('selectionchange', syncFormats)
    return () => document.removeEventListener('selectionchange', syncFormats)
  }, [])

  useEffect(() => {
    const onUp = (ev: MouseEvent) => {
      if ((ev.target as HTMLElement | null)?.closest?.('[data-ai-panel],[data-slash-panel]')) return
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed || !editorRef.current?.contains(sel.anchorNode)) {
        setFloatPos(null)
        return
      }
      const text = sel.toString().trim()
      if (text.length < 2) {
        setFloatPos(null)
        return
      }
      selRange.current = sel.getRangeAt(0).cloneRange()
      const rect = sel.getRangeAt(0).getBoundingClientRect()
      setSelText(text)
      setAiState('menu')
      const above = rect.top > 300
      setFloatPos({
        x: Math.min(Math.max(rect.left + rect.width / 2, 190), window.innerWidth - 190),
        y: above ? rect.top - 8 : rect.bottom + 8,
        above,
      })
    }
    document.addEventListener('mouseup', onUp)
    return () => document.removeEventListener('mouseup', onUp)
  }, [])

  useEffect(() => {
    if (!slashPos && !styleOpen) return
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      if (slashPos && !target.closest('[data-slash-panel]')) setSlashPos(null)
      if (styleOpen && !target.closest('[data-style-menu]')) setStyleOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [slashPos, styleOpen])

  const runAi = (action: string, promptOverride?: string) => {
    if (action === '自定义改写' && promptOverride === undefined) {
      setAiAction('自定义改写')
      setCustomPrompt('')
      setAiState('custom')
      return
    }
    if (aiTimer.current) clearTimeout(aiTimer.current)
    setAiAction(action)
    setAiState('running')

    if (backendConnected) {
      void runAiCompose(chapterId, {
        action,
        selectedText: selText,
        customPrompt: promptOverride?.trim() || undefined,
      })
        .then((res) => {
          setAiResultText(res?.text || fallbackAiResults[action] || selText)
          setAiState('result')
        })
        .catch((err) => {
          showToast((err as Error).message || 'AI 改写失败', 'info')
          setFloatPos(null)
        })
      return
    }

    aiTimer.current = setTimeout(() => {
      setAiResultText(
        promptOverride?.trim()
          ? `${selText}（已按「${promptOverride.trim()}」改写优化）`
          : (fallbackAiResults[action] ?? selText)
      )
      setAiState('result')
    }, 950)
  }

  const insertMarked = (range: Range, text: string, title: string) => {
    const html = `<span class="ai-mark" title="${title}">${escapeHtml(text).replace(/\n/g, '<br>')}</span>`
    range.deleteContents()
    const frag = range.createContextualFragment(html)
    const last = frag.lastChild
    range.insertNode(frag)
    if (last) {
      const after = document.createRange()
      after.setStartAfter(last)
      after.collapse(true)
      const s = window.getSelection()
      s?.removeAllRanges()
      s?.addRange(after)
    }
  }

  const applyResult = () => {
    const result = aiResultText || fallbackAiResults[aiAction] || selText
    if (selRange.current) {
      insertMarked(selRange.current, result, 'AI 改写 · 作者已确认')
      selRange.current = null
    }
    setFloatPos(null)
    editorRef.current?.focus()
    commit()
    showToast(`已${aiAction === '润色' ? '润色并' : ''}替换选中内容 · AI 修改已标识留痕`)
  }

  const onEditorKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === '/') {
      e.preventDefault()
      const sel = window.getSelection()
      if (sel && sel.rangeCount) {
        const range = sel.getRangeAt(0).cloneRange()
        slashRange.current = range
        const rect = range.getBoundingClientRect()
        const editorRect = editorRef.current?.getBoundingClientRect()
        const x = rect.left > 0 ? rect.left : (editorRect?.left ?? 100) + 32
        const y = rect.bottom > 0 ? rect.bottom + 6 : (editorRect?.top ?? 120) + 48
        setSlashPos({
          x: Math.min(Math.max(x, 16), window.innerWidth - 304),
          y: Math.min(y, window.innerHeight - 280),
        })
      }
    }
    if (e.key === 'Escape') {
      setSlashPos(null)
      setFloatPos(null)
    }
  }

  const insertLiteralSlash = () => {
    setSlashPos(null)
    const range = slashRange.current
    if (range) {
      const node = document.createTextNode('/')
      range.deleteContents()
      range.insertNode(node)
      const after = document.createRange()
      after.setStartAfter(node)
      after.collapse(true)
      const s = window.getSelection()
      s?.removeAllRanges()
      s?.addRange(after)
      slashRange.current = null
    }
    editorRef.current?.focus()
    commit()
  }

  const insertTextAtSlash = (insert: string, name: string) => {
    const targetRange =
      slashRange.current ?? (window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0) : null)
    if (targetRange && editorRef.current?.contains(targetRange.commonAncestorContainer)) {
      insertMarked(targetRange, insert, 'AI 生成内容 · 待作者确认')
    } else if (editorRef.current) {
      editorRef.current.insertAdjacentHTML(
        'beforeend',
        `<p><span class="ai-mark" title="AI 生成内容 · 待作者确认">${escapeHtml(insert.trim())}</span></p>`
      )
    }
    slashRange.current = null
    editorRef.current?.focus()
    commit()
    showToast(`「${name}」已生成并插入，AI 内容已标识，需作者确认后入稿`)
  }

  const runSlash = (name: string) => {
    setSlashPos(null)
    if (backendConnected) {
      setSlashBusy(true)
      const surroundingText = (editorRef.current?.innerText ?? '').slice(-1000)
      const actionKey =
        name === '智能续写'
          ? '继续写'
          : name === '生成本章初稿'
            ? 'draft'
            : name === '润色本段'
              ? '润色'
              : name === '精简重复'
                ? '缩写'
                : name
      void runAiCompose(chapterId, { action: actionKey, surroundingText })
        .then((res) => {
          insertTextAtSlash(res?.text || '', name)
        })
        .catch((err) => {
          showToast((err as Error).message || 'AI 指令执行失败', 'info')
        })
        .finally(() => setSlashBusy(false))
      return
    }

    const insert =
      name === '生成章节导读'
        ? '\n【章节导读 · AI 草拟待确认】本章三篇报道横跨九十年代，从晨雾写到灯火，记录古巷在时代中的呼吸。\n'
        : name === '智能续写'
          ? ' 巷子不怕老，怕的是没人记得它从前的样子——这是采访中一位老先生说的话，三十年过去，我一直记着。'
          : name === '生成本章初稿'
            ? `\n${activeChapter?.intro ?? '本章结合既有素材与口述记录整理成篇，展现城市肌理与人物风貌。'}这段初稿由 AI 基于大纲起草，作者可直接删改确认。\n`
            : `\n【${name} · AI 处理结果已插入】\n`
    insertTextAtSlash(insert, name)
  }

  const locateArticle = (title: string) => {
    const heads = editorRef.current?.querySelectorAll('h2, h3') ?? []
    const key = title.split('：')[0].slice(0, 4)
    const hit = Array.from(heads).find((h) => h.textContent?.includes(key))
    if (hit) {
      hit.scrollIntoView({ behavior: 'smooth', block: 'center' })
      const el = hit as HTMLElement
      el.style.background = 'hsl(9 62% 37% / 0.1)'
      setTimeout(() => { el.style.background = '' }, 1200)
      setMissingArticle(null)
      return
    }
    const mat = materialPool.find((m) => m.title === title)
    setMissingArticle(mat ? { title: mat.title, date: mat.date, words: mat.words } : { title, date: '', words: 0 })
  }

  const appendArticle = () => {
    const el = editorRef.current
    if (!missingArticle || !el) return
    el.insertAdjacentHTML(
      'beforeend',
      `<h3>${escapeHtml(missingArticle.title)}</h3><p>（据 ${escapeHtml(missingArticle.date)} 原稿整理，素材 ${missingArticle.words} 字，正文待撰写）</p>`
    )
    commit()
    setMissingArticle(null)
    showToast('已在本章末尾补入篇目标题与素材占位，可直接续写')
    el.querySelector('h3:last-of-type')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const generateChapterDraft = (isRegen = false) => {
    if (writeTimer.current) clearTimeout(writeTimer.current)
    draftAbortRef.current?.abort()
    setWriting('running')

    if (backendConnected) {
      const ctrl = new AbortController()
      draftAbortRef.current = ctrl
      void runAiCompose(chapterId, { action: 'draft' }, ctrl.signal)
        .then((res) => {
          if (ctrl.signal.aborted) return
          const el = editorRef.current
          if (el && res) {
            if (isRegen) {
              el.querySelectorAll('[data-ai-draft="1"]').forEach((n) => n.remove())
            }
            const wrapped = `<div data-ai-draft="1" class="ai-mark-block" title="AI 初稿 · 待作者确认">${res.html || `<p>${escapeHtml(res.text)}</p>`}</div>`
            if (el.innerText.trim() === '（本章待编纂）' || el.innerText.trim() === '') {
              el.innerHTML = wrapped
            } else {
              el.insertAdjacentHTML('beforeend', wrapped)
            }
            commit()
          }
          setWriting('done')
          showToast(
            isRegen
              ? '已重新生成本章初稿并更新至编辑区'
              : '本章正文初稿已生成并写入编辑区，AI 内容已标识，请逐项确认'
          )
        })
        .catch((err) => {
          if ((err as Error).name === 'AbortError') return
          setWriting('idle')
          showToast((err as Error).message || '生成初稿失败', 'info')
        })
        .finally(() => {
          if (draftAbortRef.current === ctrl) draftAbortRef.current = null
        })
      return
    }

    writeTimer.current = setTimeout(() => {
      const el = editorRef.current
      if (el) {
        if (isRegen) {
          el.querySelectorAll('[data-ai-draft="1"]').forEach((n) => n.remove())
        }
        const ch = activeChapter
        const draftHtml = `<div data-ai-draft="1" class="ai-mark-block" title="AI 初稿 · 待作者确认"><p>${escapeHtml(
          `${ch?.no ?? ''}「${ch?.title ?? ''}」初稿（AI 辅助起草）：${ch?.intro ?? ''} 顺着时间线索回望，这些散落在采访本与报纸版面里的细节重新连成一片，既保留了当事人的口吻，也让读者能够沿着街巷的脉络走进那段城市记忆。`
        )}</p></div>`
        if (el.innerText.trim() === '（本章待编纂）') {
          el.innerHTML = `<h2>${escapeHtml(`${ch?.no ?? ''} ${ch?.title ?? ''}`)}</h2>${draftHtml}`
        } else {
          el.insertAdjacentHTML('beforeend', draftHtml)
        }
        commit()
      }
      setWriting('done')
      showToast(
        isRegen
          ? '已重新生成本章初稿并更新至编辑区'
          : '本章正文初稿已生成并写入编辑区，AI 内容已标识，请逐项确认'
      )
    }, 1800)
  }

  const deleteChapterDraft = () => {
    const el = editorRef.current
    if (el) {
      el.querySelectorAll('[data-ai-draft="1"]').forEach((n) => n.remove())
      if (!el.innerText.trim()) {
        el.innerHTML = '<p>（本章待编纂）</p>'
      }
      commit()
    }
    setWriting('idle')
    showToast('已移除本次 AI 生成的初稿段落（已确认正文不受影响）')
  }

  const confirmChapterDraft = () => {
    const el = editorRef.current
    if (el) {
      // 去除待确认虚线块容器，保留其内部干净排版 HTML
      el.querySelectorAll('[data-ai-draft="1"]').forEach((box) => {
        const parent = box.parentNode
        if (!parent) return
        while (box.firstChild) parent.insertBefore(box.firstChild, box)
        parent.removeChild(box)
      })
      commit()
    }
    setWriting('idle')
    saveVersion()
  }

  const exec = (cmd: string, key?: 'b' | 'i' | 'u') => {
    document.execCommand(cmd, false)
    editorRef.current?.focus()
    if (key) {
      setFormats((f) => ({ ...f, [key]: document.queryCommandState(cmd) }))
    }
    commit()
  }

  const applyBlock = (label: string, tag: string) => {
    setBlockStyle(label)
    document.execCommand('formatBlock', false, tag)
    editorRef.current?.focus()
    commit()
  }

  const exportDoc = () => {
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><style>body{font-family:SimSun,serif;line-height:1.9}blockquote{border-left:3px solid #9e3826;padding-left:12px;color:#555}</style></head><body>${editorRef.current?.innerHTML ?? ''}</body></html>`
    const blob = new Blob(['\ufeff', html], { type: 'application/msword' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${workTitle}-${activeChapter?.title ?? chapterId}.doc`
    a.click()
    URL.revokeObjectURL(a.href)
    showToast(`已导出「${activeChapter?.title ?? chapterId}」为 DOC 文稿`)
  }

  const saveVersion = () => {
    pushVersion(
      chapterId,
      editorRef.current?.innerHTML ?? '',
      `手动保存 · ${activeChapter?.no ?? ''} ${activeChapter?.title ?? ''}`
    )
    showToast('已保存当前版本，可在「版本记录」中随时恢复')
  }

  return (
    <div className="m-enter">
      <div className="flex flex-wrap items-start sm:items-center justify-between gap-3 mb-1.5">
        <div>
          <h2 className="font-serif-cn text-2xl font-bold tracking-tight">章节编纂</h2>
          <p className="text-sm text-muted-foreground mt-1">
            划选文字唤起 AI 改写，输入「/」唤起智能写作指令；改稿自动持久化保存，切章不丢稿
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setVersionsOpen(true)}>
            <History className="w-3.5 h-3.5" />版本记录
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={exportDoc}>
            <Download className="w-3.5 h-3.5" />导出稿件
          </Button>
          <Button size="sm" className="gap-1.5" onClick={saveVersion}>
            <Save className="w-3.5 h-3.5" />保存本章
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 mt-4 mb-4 rounded-xl border bg-card px-4 py-2.5">
        <span className="text-xs text-muted-foreground shrink-0">本章编纂方式</span>
        <Badge className="text-xs font-normal">{composeModeMeta[mode].name}</Badge>
        <span className="text-xs text-muted-foreground">{composeModeMeta[mode].desc}</span>
        {slashBusy && (
          <span className="inline-flex items-center gap-1.5 text-xs text-primary">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />AI 正在撰写…
          </span>
        )}
        <button
          onClick={onBackToOutline}
          className="ml-auto text-xs text-primary font-medium hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer"
        >
          <Settings2 className="w-3.5 h-3.5" />调整方式
        </button>
      </div>

      {mode === 'create' && (
        <div className="mb-4 rounded-lg border border-sky-300/80 bg-sky-50/75 px-4 py-2.5 text-xs sm:text-sm text-sky-950">
          辅助创作仅用于前言、章节导读与非纪实性过渡段；AI 生成内容均带虚线底纹标识，需作者逐项确认后入稿。
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-4">
        <aside className="w-full lg:w-52 shrink-0 bg-card border rounded-xl p-3 self-start">
          <div className="text-xs font-medium text-muted-foreground px-2 mb-2">全书目录</div>
          <div className="flex lg:block gap-1 overflow-x-auto lg:overflow-visible scrollbar-thin">
            {chaptersList.map((c) => {
              const arts = materialPool.filter((m) => m.chapterId === c.id)
              const active = chapterId === c.id
              return (
                <div key={c.id} className="lg:mb-1 shrink-0 lg:shrink">
                  <button
                    onClick={() => selectChapter(c.id)}
                    className={cn(
                      'w-full flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors cursor-pointer',
                      active ? 'bg-primary/[0.08] text-primary font-medium' : 'hover:bg-accent'
                    )}
                  >
                    <ChevronRight className={cn('w-3.5 h-3.5 shrink-0 transition-transform', active && 'rotate-90')} />
                    <span className="truncate">{c.no} {c.title}</span>
                  </button>
                  {active && arts.length > 0 && (
                    <div className="hidden lg:block ml-6 mt-0.5 space-y-0.5">
                      {arts.map((a) => (
                        <button
                          key={a.id}
                          onClick={() => locateArticle(a.title)}
                          className="w-full text-left text-xs text-muted-foreground px-2 py-1 rounded hover:bg-accent hover:text-foreground truncate transition-colors cursor-pointer"
                        >
                          {a.title}
                        </button>
                      ))}
                    </div>
                  )}
                  {active && arts.length === 0 && c.plannedSections && c.plannedSections.length > 0 && (
                    <div className="hidden lg:block ml-6 mt-0.5 space-y-0.5">
                      {c.plannedSections.map((sec, idx) => (
                        <button
                          key={idx}
                          onClick={() => locateArticle(sec)}
                          className="w-full text-left text-xs text-muted-foreground px-2 py-1 rounded hover:bg-accent hover:text-foreground truncate transition-colors cursor-pointer"
                          title={sec}
                        >
                          {sec}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </aside>

        <div className="flex-1 min-w-0 space-y-4">
          {missingArticle && (
            <div className="rounded-lg border border-amber-300/80 bg-amber-50/75 px-4 py-2.5 flex items-center gap-3">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <div className="text-xs sm:text-sm text-amber-950 min-w-0">
                <span className="font-medium">《{missingArticle.title}》尚未编入本章正文。</span>
                <span className="text-amber-900/90">可一键补入章末占位后直接续写。</span>
              </div>
              <div className="ml-auto flex items-center gap-2 shrink-0">
                <Button size="sm" className="h-7 text-xs gap-1" onClick={appendArticle}>
                  <CornerDownRight className="w-3 h-3" />补到章末
                </Button>
                <button
                  onClick={() => setMissingArticle(null)}
                  className="p-1 rounded hover:bg-amber-100 text-amber-800 cursor-pointer"
                  aria-label="关闭提示"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="bg-card border rounded-xl overflow-hidden flex flex-col">
            <div className="flex items-center gap-1 px-3 py-2 border-b bg-secondary/40 flex-wrap">
              <div className="relative" data-style-menu>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setStyleOpen((v) => !v)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs sm:text-sm hover:bg-accent cursor-pointer"
                >
                  <span>{blockStyle}</span>
                  <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', styleOpen && 'rotate-180')} />
                </button>
                {styleOpen && (
                  <div className="absolute left-0 top-full mt-1 w-36 bg-card border rounded-lg shadow-lg py-1 z-30">
                    {[['正文（默认）', 'p'], ['一级标题', 'h2'], ['二级标题', 'h3'], ['引用', 'blockquote']].map(([label, tag]) => (
                      <button
                        key={tag}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => { applyBlock(label, tag); setStyleOpen(false) }}
                        className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent cursor-pointer"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <span className="w-px h-4 bg-border mx-1" />
              <select
                value={fontSize}
                onChange={(e) => setFontSize(e.target.value)}
                aria-label="编辑区字号"
                className="bg-transparent text-xs sm:text-sm px-1.5 py-1 rounded-md hover:bg-accent outline-none cursor-pointer tabular-nums"
              >
                {['14', '16', '18', '20', '24'].map((s) => (
                  <option key={s} value={s}>{s}px</option>
                ))}
              </select>

              <span className="w-px h-4 bg-border mx-1" />
              <button
                type="button"
                title="加粗"
                aria-label="加粗"
                aria-pressed={formats.b}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => exec('bold', 'b')}
                className={cn('p-1.5 rounded-md hover:bg-accent cursor-pointer', formats.b && 'bg-primary/12 text-primary')}
              >
                <Bold className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="斜体"
                aria-label="斜体"
                aria-pressed={formats.i}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => exec('italic', 'i')}
                className={cn('p-1.5 rounded-md hover:bg-accent cursor-pointer', formats.i && 'bg-primary/12 text-primary')}
              >
                <Italic className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="下划线"
                aria-label="下划线"
                aria-pressed={formats.u}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => exec('underline', 'u')}
                className={cn('p-1.5 rounded-md hover:bg-accent cursor-pointer', formats.u && 'bg-primary/12 text-primary')}
              >
                <Underline className="w-4 h-4" />
              </button>

              <span className="w-px h-4 bg-border mx-1" />
              <button type="button" title="左对齐" aria-label="左对齐" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyLeft')} className="p-1.5 rounded-md hover:bg-accent cursor-pointer"><AlignLeft className="w-4 h-4" /></button>
              <button type="button" title="居中" aria-label="居中" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyCenter')} className="p-1.5 rounded-md hover:bg-accent cursor-pointer"><AlignCenter className="w-4 h-4" /></button>
              <button type="button" title="右对齐" aria-label="右对齐" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyRight')} className="p-1.5 rounded-md hover:bg-accent cursor-pointer"><AlignRight className="w-4 h-4" /></button>

              <span className="ml-auto hidden sm:inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Wand2 className="w-3.5 h-3.5" />输入 / 唤起指令 · 划选文字改写
              </span>
            </div>

            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              onInput={commit}
              onKeyDown={onEditorKeyDown}
              aria-label="章节正文编辑器"
              className="flex-1 px-6 sm:px-9 py-7 outline-none overflow-y-auto scrollbar-thin max-h-[540px] min-h-[420px] leading-[1.9] text-foreground/95
                [&_h2]:font-serif-cn [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:mb-4 [&_h2]:tracking-tight
                [&_h3]:font-serif-cn [&_h3]:text-lg [&_h3]:font-bold [&_h3]:mt-6 [&_h3]:mb-3
                [&_p]:mb-4 [&_blockquote]:border-l-2 [&_blockquote]:border-primary/50 [&_blockquote]:bg-secondary/50 [&_blockquote]:px-4 [&_blockquote]:py-3 [&_blockquote]:rounded-r-lg [&_blockquote]:text-sm [&_blockquote]:mb-5 [&_blockquote]:text-muted-foreground"
              style={{ fontSize: `${fontSize}px` }}
            />

            <div className="flex flex-wrap items-center gap-4 px-4 py-2.5 border-t text-xs text-muted-foreground bg-secondary/30 tabular-nums">
              <span>字数：{wordCount}</span>
              <span>最近保存 {versions[chapterId]?.[0]?.time ?? '—'}</span>
              <span className="text-emerald-700">
                {backendConnected ? '改稿自动落库保存 · 刷新不丢失' : '改稿即时暂存 · 切换章节不丢失'}
              </span>
              <span className="ml-auto inline-flex items-center gap-1.5 text-foreground/75">
                <BookOpen className="w-3.5 h-3.5" />
                {activeChapter?.no} · {activeChapter?.title}
              </span>
            </div>
          </div>

          {mode === 'create' && (
            <div className="rounded-xl border border-sky-300/80 bg-sky-50/60 overflow-hidden">
              <div className="flex items-center gap-2 px-4 pt-3 text-xs text-sky-900">
                <Sparkles className="w-3.5 h-3.5" />
                <span>章节写作 · 基于大纲梗概生成初稿并写入编辑区，可直接审阅删改</span>
              </div>
              <div className="flex items-center gap-2 px-4 py-3 flex-wrap">
                {writing === 'idle' && (
                  <Button size="sm" className="gap-1.5" onClick={() => generateChapterDraft(false)}>
                    <Wand2 className="w-3.5 h-3.5" />生成本章正文初稿
                  </Button>
                )}
                {writing === 'running' && (
                  <>
                    <span className="flex items-center gap-2 text-sm text-sky-950 px-2">
                      <Loader2 className="w-4 h-4 animate-spin" />AI 正在起草本章初稿…
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 bg-card"
                      onClick={() => {
                        if (writeTimer.current) clearTimeout(writeTimer.current)
                        draftAbortRef.current?.abort()
                        draftAbortRef.current = null
                        setWriting('idle')
                        showToast('已停止生成', 'info')
                      }}
                    >
                      停止生成
                    </Button>
                  </>
                )}
                {writing === 'done' && (
                  <>
                    {nextChapter && (
                      <Button
                        size="sm"
                        className="gap-1.5"
                        onClick={() => {
                          selectChapter(nextChapter.id)
                          showToast(`已切换至${nextChapter.no}「${nextChapter.title}」`)
                        }}
                      >
                        <FastForward className="w-3.5 h-3.5" />继续写下一章
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 bg-card"
                      onClick={() => showToast('请在编辑区划选任意句子，即可唤起 AI 改写浮窗', 'info')}
                    >
                      <Sparkles className="w-3.5 h-3.5" />智能改写
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 bg-card"
                      onClick={() => generateChapterDraft(true)}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />重新生成
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 bg-card text-destructive hover:text-destructive"
                      onClick={deleteChapterDraft}
                    >
                      <Trash2 className="w-3.5 h-3.5" />删除初稿
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 bg-card"
                      onClick={confirmChapterDraft}
                    >
                      <Check className="w-3.5 h-3.5" />确认入稿
                    </Button>
                  </>
                )}
                {writing === 'idle' && (
                  <span className="text-xs text-sky-800/80 ml-1">也可在正文输入「/」选择「生成本章初稿」</span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {floatPos && (
        <div
          data-ai-panel
          className={cn(
            'fixed z-50 -translate-x-1/2 bg-[#26211b] text-[#f5efe4] rounded-xl shadow-2xl border border-white/10 overflow-hidden',
            floatPos.above && '-translate-y-full'
          )}
          style={{ left: floatPos.x, top: floatPos.y }}
        >
          {aiState === 'menu' && (
            <div className="py-1.5 w-40">
              {aiActions.map((a) => (
                <button
                  key={a}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runAi(a)}
                  className="w-full flex items-center gap-2 px-3.5 py-2 text-sm hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300/80" />
                  <span>{a}</span>
                </button>
              ))}
            </div>
          )}
          {aiState === 'custom' && (
            <div className="w-80 p-3.5 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs text-[#f5efe4]/80">
                <Sparkles className="w-3 h-3 text-amber-300" />
                <span>自定义改写要求</span>
              </div>
              <input
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && customPrompt.trim()) {
                    runAi('自定义改写', customPrompt)
                  }
                  if (e.key === 'Escape') setAiState('menu')
                }}
                autoFocus
                placeholder="例如：改为更克制的特稿口吻、压缩到 30 字内"
                className="w-full h-9 rounded-md bg-white/10 border border-white/20 px-2.5 text-xs text-[#f5efe4] placeholder:text-[#f5efe4]/45 outline-none focus:border-amber-300"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!customPrompt.trim()}
                  onClick={() => runAi('自定义改写', customPrompt)}
                  className="flex-1 rounded-md bg-primary text-primary-foreground text-xs font-medium py-1.5 hover:bg-[#892f20] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  开始改写
                </button>
                <button
                  type="button"
                  onClick={() => setAiState('menu')}
                  className="px-3 rounded-md border border-white/20 text-xs hover:bg-white/10 transition-colors cursor-pointer"
                >
                  返回
                </button>
              </div>
            </div>
          )}
          {aiState === 'running' && (
            <div className="flex items-center gap-2 px-5 py-3.5 text-sm">
              <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
              <span>AI 正在{aiAction}…</span>
            </div>
          )}
          {aiState === 'result' && (
            <div className="w-80 p-4">
              <div className="flex items-center gap-1.5 text-xs text-[#f5efe4]/70 mb-2">
                <Sparkles className="w-3 h-3 text-amber-300" />
                <span>{aiAction}结果</span>
              </div>
              <p className="text-sm leading-6 whitespace-pre-wrap mb-3.5 font-serif-cn font-normal max-h-56 overflow-y-auto">
                {aiResultText}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={applyResult}
                  className="flex-1 flex items-center justify-center gap-1 rounded-md bg-primary text-primary-foreground text-xs font-medium py-2 hover:bg-[#892f20] transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />替换选中内容
                </button>
                <button
                  type="button"
                  onClick={() => runAi(aiAction)}
                  className="px-3 rounded-md border border-white/20 text-xs hover:bg-white/10 transition-colors cursor-pointer"
                >
                  重试
                </button>
                <button
                  type="button"
                  onClick={() => setFloatPos(null)}
                  className="px-3 rounded-md border border-white/20 text-xs hover:bg-white/10 transition-colors cursor-pointer"
                >
                  取消
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {slashPos && (
        <div
          data-slash-panel
          className="fixed z-50 w-72 bg-card border rounded-xl shadow-2xl py-1.5"
          style={{ left: slashPos.x, top: slashPos.y }}
        >
          <div className="px-3 py-1.5 text-xs text-muted-foreground flex items-center gap-1.5 border-b mb-1">
            <Wand2 className="w-3.5 h-3.5 text-primary" />
            <span>智能写作指令</span>
          </div>
          {slashCommands.map((c) => (
            <button
              key={c.name}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runSlash(c.name)}
              className="w-full text-left px-3 py-2 hover:bg-accent transition-colors cursor-pointer"
            >
              <div className="text-sm font-medium">{c.name}</div>
              <div className="text-xs text-muted-foreground">{c.desc}</div>
            </button>
          ))}
          <div className="border-t mt-1 pt-1 px-2 flex items-center justify-between">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={insertLiteralSlash}
              className="text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded hover:bg-accent transition-colors cursor-pointer"
            >
              输入普通「/」
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setSlashPos(null)}
              className="text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded hover:bg-accent transition-colors cursor-pointer"
            >
              Esc 关闭
            </button>
          </div>
        </div>
      )}

      <Modal
        open={versionsOpen}
        onClose={() => setVersionsOpen(false)}
        title={`版本记录 · ${activeChapter?.no ?? ''} ${activeChapter?.title ?? ''}`}
        width={480}
        bodyClassName="divide-y"
        footer={<Button variant="outline" size="sm" onClick={() => setVersionsOpen(false)}>关闭</Button>}
      >
        {(versions[chapterId] ?? []).length === 0 ? (
          <div className="py-12 text-center text-sm text-muted-foreground">
            本章还没有保存过版本记录，点击右上角「保存本章」即可留下版本快照
          </div>
        ) : (
          (versions[chapterId] ?? []).map((v, i) => (
            <div key={v.id} className="px-6 py-4 flex items-center gap-3">
              <FileSignature className="w-4 h-4 text-muted-foreground shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm tabular-nums">{v.label}</span>
                  {i === 0 && <Badge variant="secondary" className="text-xs font-normal">最新保存</Badge>}
                </div>
                <div className="text-xs text-muted-foreground mt-0.5">{v.note} · {v.time}</div>
              </div>
              {i > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="ml-auto h-7 text-xs gap-1 shrink-0"
                  onClick={() => {
                    const html = restoreVersion(chapterId, v.id)
                    if (html !== null && editorRef.current) {
                      editorRef.current.innerHTML = html
                      updateCount()
                      setVersionsOpen(false)
                      showToast(`已恢复到 ${v.label}，正文内容已更新`)
                    }
                  }}
                >
                  <Undo2 className="w-3 h-3" />恢复
                </Button>
              )}
            </div>
          ))
        )}
      </Modal>
    </div>
  )
}
