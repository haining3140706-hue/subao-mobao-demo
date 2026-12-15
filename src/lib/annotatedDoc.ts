import type { ErrataItem } from '@/types'

/* ────────────────────────────────────────────────────────────
   审校批注稿：把当前书稿正文与智能审校的批注合成一份可交付文档。
   - 正文取自编纂页的最新内容（DemoStore.content），不是另写一份样例；
   - 批注挂在对应章节，正文里能定位到原句的直接高亮并打上批注号；
   - 打印 / 另存为 PDF 即为客户拿到的那份「审校批注稿」。
   ──────────────────────────────────────────────────────────── */

const TYPE_ORDER: ErrataItem['type'][] = ['字词标点', '事实疑点', '体例格式', '表述一致性', '导向风险']

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** 在正文中把批注引文包成高亮并打上批注号，返回是否命中 */
function highlightQuote(html: string, quote: string, no: number): { html: string; hit: boolean } {
  // 摘要里的省略号不算正文内容，比对时去掉；再取前 12 字兜底
  const key = quote.replace(/[…\s]+$/g, '').slice(0, 12)
  if (!key) return { html, hit: false }

  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html')
  const root = doc.getElementById('root')
  if (!root) return { html, hit: false }

  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let node: Node | null = walker.nextNode()
  while (node) {
    const text = node.textContent ?? ''
    let at = text.indexOf(quote)
    let len = quote.length
    if (at < 0) {
      at = text.indexOf(key)
      len = key.length
    }
    if (at >= 0) {
      const rest = (node as Text).splitText(at + len)
      const target = (node as Text).splitText(at)
      const mark = doc.createElement('mark')
      mark.className = 'q'
      mark.textContent = target.textContent
      const sup = doc.createElement('sup')
      sup.className = 'no'
      sup.textContent = String(no)
      mark.append(sup)
      target.parentNode?.replaceChild(mark, target)
      void rest
      return { html: root.innerHTML, hit: true }
    }
    node = walker.nextNode()
  }
  return { html, hit: false }
}

export interface ManuscriptInput {
  title: string
  author: string
  authorRole: string
  content: Record<string, string>
  chapters: { id: string; no: string; title: string }[]
  errata: ErrataItem[]
}

/** 生成批注稿 HTML */
export function buildAnnotatedManuscript(input: ManuscriptInput): string {
  const { title, author, authorRole, content, chapters, errata } = input
  const time = new Date().toLocaleString('zh-CN', { hour12: false })

  // 全局批注编号，按章节顺序编排
  let seq = 0

  const blocks = chapters.map((ch) => {
    const list = errata.filter((e) => e.chapter.startsWith(ch.no))
    let html = content[ch.id] ?? ''

    // 去掉正文里自带的大标题，避免与本文档的章节标题重复
    html = html.replace(/<h2[^>]*>[\s\S]*?<\/h2>/i, '')

    const notes = list.map((e) => {
      const no = ++seq
      const wrapped = highlightQuote(html, e.quote, no)
      html = wrapped.html
      return { e, no, hit: wrapped.hit }
    })

    return { ch, html, notes }
  })

  const byType = TYPE_ORDER.map((t) => ({ t, n: errata.filter((e) => e.type === t).length })).filter((x) => x.n > 0)
  const unlocated = blocks.flatMap((b) => b.notes.filter((n) => !n.hit)).length

  const chapterHtml = blocks
    .map(({ ch, html, notes }) => {
      const noteList = notes.length
        ? `<div class="notes">
        <div class="notes-h">本章批注 · ${notes.length} 处</div>
        ${notes
          .map(
            ({ e, no, hit }) => `<div class="note">
          <div class="note-meta"><span class="no">${no}</span><span class="tag">${e.type}</span><span class="loc">${escapeHtml(e.location)}</span>${hit ? '' : '<span class="flag">正文未定位到原句</span>'}</div>
          <div class="quote">原文：${escapeHtml(e.quote)}</div>
          <div class="sug">批注：${escapeHtml(e.suggestion)}</div>
        </div>`
          )
          .join('')}
      </div>`
        : ''

      return `<section class="ch">
      <h2>${escapeHtml(ch.no)}&emsp;${escapeHtml(ch.title)}</h2>
      <div class="body">${html || '<p class="empty">（本章暂无正文）</p>'}</div>
      ${noteList}
    </section>`
    })
    .join('\n')

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>《${escapeHtml(title)}》审校批注稿</title>
<style>
  :root { --ink:#2b2620; --muted:#8a7f6a; --line:#e0d7c3; --red:#a63d2a; }
  * { box-sizing: border-box; }
  body {
    margin: 0 auto; padding: 48px 56px 64px; max-width: 820px; color: var(--ink);
    font-family: "Songti SC", SimSun, "Noto Serif SC", serif; font-size: 15px; line-height: 1.95;
    background: #fffdf8;
  }
  header { border-bottom: 2px solid var(--ink); padding-bottom: 18px; margin-bottom: 28px; }
  h1 { font-size: 26px; margin: 0 0 10px; letter-spacing: .04em; }
  .meta { color: var(--muted); font-size: 13px; line-height: 1.9; }
  .stats { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  .stats span { border: 1px solid var(--line); border-radius: 999px; padding: 2px 10px; font-size: 12px; color: #5a5245; background: #faf6ec; }
  section.ch { margin: 0 0 34px; }
  section.ch h2 { font-size: 19px; margin: 30px 0 14px; padding-left: 10px; border-left: 4px solid var(--red); }
  .body h3 { font-size: 16px; margin: 22px 0 8px; }
  .body p { margin: 0 0 12px; text-indent: 2em; text-align: justify; }
  .body blockquote { margin: 0 0 16px; padding: 10px 14px; background: #f7f1e4; border-left: 3px solid var(--line); color: #5a5245; font-size: 13.5px; }
  .empty { color: var(--muted); }
  mark.q { background: #ffe9a8; padding: 0 1px; border-radius: 2px; }
  mark.q sup.no { color: var(--red); font-size: 10px; font-weight: bold; margin-left: 1px; vertical-align: super; }
  .notes { margin-top: 14px; padding: 12px 16px; background: #fbf7ee; border: 1px solid var(--line); border-radius: 6px; }
  .notes-h { font-size: 13px; color: var(--red); font-weight: bold; margin-bottom: 8px; }
  .note { padding: 8px 0; border-top: 1px dashed #e7dfcd; font-size: 13px; line-height: 1.85; }
  .note:first-of-type { border-top: 0; }
  .note-meta { display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 12px; }
  .note-meta .no { display: inline-flex; width: 18px; height: 18px; align-items: center; justify-content: center; border-radius: 50%; background: var(--red); color: #fff; font-size: 11px; }
  .tag { border: 1px solid #ddd0b6; border-radius: 3px; padding: 0 5px; color: #6b5f48; }
  .flag { color: #9a5a12; border: 1px solid #e8d3ad; background: #fdf5e5; border-radius: 3px; padding: 0 5px; }
  .quote { color: #6b5f48; }
  .sug { color: #2b2620; }
  footer { margin-top: 32px; padding-top: 14px; border-top: 1px solid var(--line); color: var(--muted); font-size: 12px; line-height: 1.9; }
  @media print {
    body { background: #fff; padding: 0; max-width: none; font-size: 12pt; }
    section.ch { page-break-inside: avoid; }
  }
</style>
</head>
<body>
<header>
  <h1>《${escapeHtml(title)}》审校批注稿</h1>
  <div class="meta">
    作者：${escapeHtml(author)} · ${escapeHtml(authorRole)}<br>
    审校范围：全书 ${chapters.length} 章 · 共 ${errata.length} 处批注 · 审校完成时间 ${time}
  </div>
  <div class="stats">
    ${byType.map((x) => `<span>${x.t} ${x.n}</span>`).join('')}
    <span>批注稿版本：终稿送审版</span>
  </div>
</header>
${chapterHtml}
<footer>
  说明：本批注稿由智能审校生成，正文为作者当前编纂内容，批注按章节附于正文之后，批注号与正文高亮处对应。<br>
  智能审校为辅助工具，事实核验与内容导向判断仍由作者及专业编辑负责。修订完成后可在作品工作台更新正文并重新审校。
  ${unlocated ? `<br>注：有 ${unlocated} 处批注所引原句在正文节选中未能定位，已在批注行标注，请对照原稿核对。` : ''}
</footer>
</body>
</html>`
}
