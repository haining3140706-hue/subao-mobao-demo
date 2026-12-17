import { useRef, useState } from 'react'
import {
  FileText, FileImage, AlertTriangle, Search, Upload, Tag,
  Eye, Download, Trash2, RotateCcw, CloudUpload, CheckCircle2, Loader2,
} from 'lucide-react'
import { apiUrl } from '@/lib/api'
import { useDemo } from '@/store/demo'
import Modal from '@/components/Modal'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

const filters = ['全部', '市井', '人物', '城市变迁', '美食', '园林', '古巷', '非遗', '纪实', '新导入']

type Tab = 'records' | 'recycle'

export default function Materials() {
  const {
    backendConnected, activeWorkId, draft, recycled, recycle, restore, deleteMaterial,
    uploads, uploadFiles, materialPool, customTags, addCustomTag, showToast,
  } = useDemo()
  const [kw, setKw] = useState('')
  const [tag, setTag] = useState('全部')
  const [selected, setSelected] = useState<string | null>(null)
  const [expandedPreview, setExpandedPreview] = useState(false)
  const [tab, setTab] = useState<Tab>('records')
  const [uploadOpen, setUploadOpen] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [addingTag, setAddingTag] = useState(false)
  const [newTag, setNewTag] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  const active = materialPool.filter((m) => !recycled.includes(m.id))
  const bin = materialPool.filter((m) => recycled.includes(m.id))

  const tagsOf = (id: string, base: string[]) => {
    const extra = customTags[id] ?? []
    return Array.from(new Set([...base, ...extra]))
  }

  const list = active.filter((m) => {
    const allTags = tagsOf(m.id, m.tags)
    return (tag === '全部' || allTags.includes(tag)) && (!kw || m.title.includes(kw))
  })
  const filteredUploads = uploads.filter((u) => !kw || u.name.includes(kw))

  const effectiveSelected =
    selected && (active.some((m) => m.id === selected) || uploads.some((u) => u.id === selected))
      ? selected
      : (active[0]?.id ?? uploads[0]?.id ?? null)

  const currentMaterial = active.find((m) => m.id === effectiveSelected) ?? null
  const currentUpload = uploads.find((u) => u.id === effectiveSelected) ?? null
  const dupMaterials = active.filter((m) => m.duplicated)
  const showDupBanner =
    (!draft && recycled.some((id) => id === 'm10' || id.endsWith('_m10'))) || dupMaterials.length > 0

  const handleFiles = (fileList: File[]) => {
    if (!fileList.length) return
    setUploadOpen(false)
    if (backendConnected) {
      void uploadFiles(fileList)
    } else {
      void uploadFiles(fileList)
      showToast(`已上传 ${fileList.length} 个文件，AI 正在提取文本…`, 'info')
    }
  }

  const exportMaterial = (id: string, title: string) => {
    if (backendConnected && activeWorkId) {
      const a = document.createElement('a')
      a.href = apiUrl(`/api/works/${activeWorkId}/materials/${id}/export`)
      a.download = `${title}.txt`
      a.click()
      showToast(`《${title}》正在导出`)
      return
    }
    showToast(`《${title}》已导出为 DOCX`)
  }

  const submitTag = (materialId: string) => {
    const trimmed = newTag.trim()
    if (trimmed) {
      addCustomTag(materialId, trimmed)
      showToast(`已添加标签「${trimmed}」`)
    }
    setNewTag('')
    setAddingTag(false)
  }

  return (
    <div className="m-enter">
      <div className="flex items-start sm:items-center justify-between gap-4 mb-1.5">
        <div>
          <h2 className="font-serif-cn text-2xl font-bold tracking-tight">素材整理</h2>
          <p className="text-sm text-muted-foreground mt-1">
            支持 DOCX / TXT / MD 真实文档上传，自动提取正文、统计字数、查重并生成标签建议
          </p>
        </div>
        <Button className="gap-2 shrink-0" onClick={() => setUploadOpen(true)}>
          <Upload className="w-4 h-4" />
          <span>上传稿件</span>
        </Button>
      </div>

      {/* 紧凑拖拽上传条 */}
      <button
        type="button"
        onClick={() => setUploadOpen(true)}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          handleFiles(Array.from(e.dataTransfer.files))
        }}
        className={cn(
          'w-full mt-5 mb-5 rounded-xl border border-dashed bg-card px-5 py-5 flex flex-col sm:flex-row items-center justify-center gap-3 text-center sm:text-left transition-colors cursor-pointer',
          dragOver
            ? 'border-primary bg-primary/[0.04]'
            : 'border-foreground/20 hover:border-primary/60 hover:bg-card'
        )}
      >
        <div
          className={cn(
            'w-10 h-10 rounded-lg flex items-center justify-center shrink-0 transition-colors',
            dragOver ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground'
          )}
        >
          <CloudUpload className="w-5 h-5" />
        </div>
        <div>
          <div className="text-sm font-medium text-foreground">将稿件拖到此处，或点击选择文件上传</div>
          <div className="text-xs text-muted-foreground mt-0.5">
            支持 txt、docx、md，单文件 ≤ 20M，上传后自动提取全文并落库持久化
          </div>
        </div>
      </button>

      {/* 稿件库 / 回收站 + 搜索 */}
      <div className="flex flex-wrap items-center gap-2 mb-4 border-b">
        {(
          [
            ['records', `稿件库（${active.length + uploads.length}）`],
            ['recycle', `回收站（${bin.length}）`],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              'px-3.5 py-2.5 text-sm border-b-2 -mb-px transition-colors cursor-pointer tabular-nums',
              tab === t
                ? 'border-primary text-primary font-medium'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            {label}
          </button>
        ))}
        <div className="ml-auto relative mb-1.5 w-full sm:w-56">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <Input
            value={kw}
            onChange={(e) => setKw(e.target.value)}
            placeholder="搜索稿件标题…"
            aria-label="搜索稿件标题"
            className="pl-9 h-8 bg-card text-sm"
          />
        </div>
      </div>

      {tab === 'recycle' ? (
        <div className="bg-card border rounded-xl divide-y">
          {bin.length === 0 && (
            <div className="py-16 text-center text-sm text-muted-foreground">回收站为空</div>
          )}
          {bin.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
              <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
              <span className="text-sm font-medium">{m.title}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{m.words} 字 · 已移入回收站</span>
              <div className="ml-auto flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  onClick={() => {
                    restore(m.id)
                    showToast(`《${m.title}》已还原至稿件库`)
                  }}
                >
                  <RotateCcw className="w-3 h-3" />还原
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1 text-destructive border-destructive/30 hover:bg-destructive/5"
                  onClick={() => {
                    void deleteMaterial(m.id)
                    showToast(`《${m.title}》已彻底删除`, 'info')
                  }}
                >
                  <Trash2 className="w-3 h-3" />彻底删除
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          {active.length > 0 && (
            <div className="flex gap-1.5 flex-wrap mb-4" role="group" aria-label="按主题标签筛选">
              {filters.map((f) => (
                <button
                  key={f}
                  onClick={() => setTag(f)}
                  aria-pressed={tag === f}
                  className={cn(
                    'px-3 py-1 rounded-md text-xs border transition-colors cursor-pointer',
                    tag === f
                      ? 'bg-primary text-primary-foreground border-primary font-medium'
                      : 'bg-card text-foreground/80 border-border hover:bg-accent'
                  )}
                >
                  {f}
                </button>
              ))}
            </div>
          )}

          {showDupBanner && (
            <div className="mb-4 rounded-lg border border-amber-300/80 bg-amber-50/70 px-4 py-2.5 flex items-center gap-3">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <div className="text-xs sm:text-sm text-amber-950 flex-1 min-w-0">
                <span className="font-medium">发现疑似重复篇目：</span>
                <span className="text-amber-900/90">
                  {dupMaterials.length
                    ? `《${dupMaterials[0].title}》与库中既有稿件高度相似，建议核对后保留定稿。`
                    : '《葑门横街的菜市场（1997年稿）》已移入回收站，保留 2004 年重写稿。'}
                </span>
              </div>
              {bin.length > 0 && (
                <button
                  onClick={() => setTab('recycle')}
                  className="text-xs font-medium text-amber-900 underline underline-offset-4 hover:text-primary shrink-0 cursor-pointer"
                >
                  查看回收站
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
            <div className="lg:col-span-3 bg-card border rounded-xl divide-y max-h-[540px] overflow-y-auto scrollbar-thin">
              {filteredUploads.map((u) => {
                const isSel = effectiveSelected === u.id
                return (
                  <div
                    key={u.id}
                    onClick={() => setSelected(u.id)}
                    className={cn(
                      'w-full flex items-center gap-3 px-4 py-3.5 cursor-pointer transition-colors hover:bg-accent/55',
                      isSel && 'bg-primary/[0.045] border-l-2 border-l-primary'
                    )}
                  >
                    {u.status === 'extracting' ? (
                      <Loader2 className="w-4 h-4 text-primary animate-spin shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    <span className="text-sm font-medium truncate">{u.name}</span>
                    <Badge variant="secondary" className="text-xs font-normal ml-auto shrink-0">
                      {u.status === 'extracting' ? '文本提取中…' : '已提取 · 待归类'}
                    </Badge>
                  </div>
                )
              })}

              {list.map((m) => {
                const isSel = effectiveSelected === m.id
                const allTags = tagsOf(m.id, m.tags)
                return (
                  <div
                    key={m.id}
                    onClick={() => setSelected(m.id)}
                    className={cn(
                      'w-full text-left px-4 py-3.5 transition-colors hover:bg-accent/55 cursor-pointer group',
                      isSel && 'bg-primary/[0.045] border-l-2 border-l-primary'
                    )}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <FileText className={cn('w-4 h-4 shrink-0', isSel ? 'text-primary' : 'text-muted-foreground')} />
                      <span className="text-sm font-medium truncate">{m.title}</span>
                      {m.duplicated && (
                        <Badge variant="outline" className="border-amber-300 text-amber-800 bg-amber-50/70 text-[11px] font-normal shrink-0">
                          疑似重复
                        </Badge>
                      )}
                      <span
                        className={cn(
                          'ml-auto items-center gap-1 shrink-0',
                          isSel ? 'flex' : 'hidden group-hover:flex group-focus-within:flex'
                        )}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          title="查看"
                          aria-label={`查看 ${m.title}`}
                          className="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground"
                          onClick={() => setSelected(m.id)}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          title="导出"
                          aria-label={`导出 ${m.title}`}
                          className="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground"
                          onClick={() => exportMaterial(m.id, m.title)}
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          title="移入回收站"
                          aria-label={`将 ${m.title} 移入回收站`}
                          className="p-1.5 rounded hover:bg-destructive/10 text-destructive"
                          onClick={() => {
                            recycle(m.id)
                            if (selected === m.id) setSelected(null)
                            showToast('已移入回收站，可在回收站还原')
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground pl-6 flex-wrap tabular-nums">
                      <span>{m.date}</span>
                      <span>{m.words} 字</span>
                      <span>{m.source}</span>
                      <span className="flex gap-1 flex-wrap">
                        {allTags.map((t) => (
                          <span key={t} className="px-1.5 py-px rounded bg-secondary text-secondary-foreground">
                            {t}
                          </span>
                        ))}
                      </span>
                    </div>
                  </div>
                )
              })}

              {list.length === 0 && filteredUploads.length === 0 && (
                <div className="py-16 px-6 text-center">
                  <p className="text-sm text-muted-foreground">
                    {active.length === 0 && uploads.length === 0
                      ? '当前作品还没有导入稿件，请点击上方上传区导入 .txt 或 .docx 文件'
                      : '没有匹配的稿件，试试更换筛选条件或关键词'}
                  </p>
                </div>
              )}
            </div>

            <div className="lg:col-span-2 bg-card border rounded-xl p-5 max-h-[540px] overflow-y-auto scrollbar-thin">
              {currentMaterial ? (
                <>
                  <div className="flex items-center gap-2 mb-3">
                    <Badge variant="secondary" className="font-normal">{currentMaterial.source}</Badge>
                    <span className="text-xs text-muted-foreground">已授权 · {currentMaterial.date}</span>
                  </div>
                  <h3 className="font-serif-cn font-bold text-lg leading-snug mb-1.5">{currentMaterial.title}</h3>
                  <div className="text-xs text-muted-foreground mb-4 tabular-nums">
                    {currentMaterial.date} · {currentMaterial.words} 字
                  </div>
                  <div className="text-sm leading-7 text-foreground/85 border-l-2 border-primary/40 pl-3.5 mb-2 font-serif-cn font-normal whitespace-pre-wrap max-h-64 overflow-y-auto scrollbar-thin">
                    {currentMaterial.content
                      ? expandedPreview
                        ? currentMaterial.content
                        : currentMaterial.content.slice(0, 1200)
                      : currentMaterial.title.includes('平江路')
                        ? '清晨六点，平江河上的雾还没有散。摇橹的周阿婆已经从钮家巷的河埠头出发，橹声欸乃，惊起两岸人家檐下的一串鸟鸣……'
                        : '（正文预览）已完成全文提取与段落结构识别，作者可在此核对原文，确认无误后纳入作品素材库。'}
                  </div>
                  {currentMaterial.content && currentMaterial.content.length > 1200 && (
                    <button
                      type="button"
                      onClick={() => setExpandedPreview((v) => !v)}
                      className="text-xs text-primary hover:underline mb-4 cursor-pointer"
                    >
                      {expandedPreview
                        ? '收起正文预览'
                        : `展开查看全文（共 ${currentMaterial.content.length} 字）`}
                    </button>
                  )}
                  <div className="mb-3" />
                  <div className="border-t pt-4">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-2.5">
                      <Tag className="w-3.5 h-3.5" />
                      <span>标签建议（可手动补充）</span>
                    </div>
                    <div className="flex gap-1.5 flex-wrap items-center">
                      {tagsOf(currentMaterial.id, currentMaterial.tags).map((t) => (
                        <Badge key={t} variant="secondary" className="font-normal">{t}</Badge>
                      ))}
                      {addingTag ? (
                        <input
                          value={newTag}
                          onChange={(e) => setNewTag(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') submitTag(currentMaterial.id)
                            if (e.key === 'Escape') { setNewTag(''); setAddingTag(false) }
                          }}
                          onBlur={() => submitTag(currentMaterial.id)}
                          autoFocus
                          placeholder="输入标签"
                          aria-label="新增标签名"
                          className="w-24 rounded-md border border-primary bg-background px-2 py-0.5 text-xs outline-none"
                        />
                      ) : (
                        <button
                          onClick={() => setAddingTag(true)}
                          className="px-2 py-0.5 rounded-md border border-dashed border-foreground/25 text-xs text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
                        >
                          + 添加
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="mt-4 flex items-center gap-2 rounded-lg bg-secondary/65 px-3 py-2.5">
                    <FileImage className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span className="text-xs text-muted-foreground">素材权属已登记（支持在作品制作页生成配图）</span>
                  </div>
                </>
              ) : currentUpload ? (
                <>
                  <div className="flex items-center gap-2 mb-3">
                    <Badge variant="secondary" className="font-normal">新上传</Badge>
                    <span className="text-xs text-muted-foreground">
                      {currentUpload.status === 'extracting' ? '正在解析正文…' : '已完成文本提取'}
                    </span>
                  </div>
                  <h3 className="font-serif-cn font-bold text-lg leading-snug mb-2">{currentUpload.name}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed border-l-2 border-primary/40 pl-3.5">
                    {currentUpload.status === 'extracting'
                      ? '平台正在自动识别标题、正文段落与查重比对，完成后将进入稿件库。'
                      : '全文已提取完毕，进入「目录策划」后将由 AI 自动建议章节归属。'}
                  </p>
                </>
              ) : (
                <div className="py-16 text-center text-sm text-muted-foreground">
                  选择左侧任意稿件查看原文预览与授权信息
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="上传稿件"
        width={520}
        bodyClassName="px-6 py-5"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setUploadOpen(false)}>取消</Button>
            <Button size="sm" className="gap-1.5" onClick={() => fileInput.current?.click()}>
              <Upload className="w-3.5 h-3.5" />选择文件
            </Button>
          </>
        }
      >
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className="w-full rounded-xl border border-dashed border-foreground/25 py-11 flex flex-col items-center gap-2 hover:border-primary/60 hover:bg-primary/[0.03] transition-colors cursor-pointer"
        >
          <CloudUpload className="w-9 h-9 text-primary" />
          <span className="text-sm font-medium">点击选择文件，或将文件拖到此处</span>
          <span className="text-xs text-muted-foreground">支持 txt / docx / md · 单文件 ≤ 20M · 自动提取正文并查重</span>
        </button>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept=".txt,.docx,.md,.doc,.pdf"
          className="hidden"
          onChange={(e) => {
            handleFiles(Array.from(e.target.files ?? []))
            e.target.value = ''
          }}
        />
        <div className="mt-4 rounded-lg bg-secondary/70 px-4 py-3 text-xs text-muted-foreground leading-relaxed">
          上传后服务端自动提取正文、统计字数并进行相似度查重，同时生成主题标签建议。上传即视为确认素材权属或已取得必要授权。
        </div>
      </Modal>
    </div>
  )
}
