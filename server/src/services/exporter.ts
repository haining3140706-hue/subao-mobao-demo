import fs from 'node:fs'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import archiver from 'archiver'
import { config } from '../config.js'
import { resolveUploadPath } from './storage.js'

const TYPE_ORDER = ['字词标点', '事实疑点', '体例格式', '表述一致性', '导向风险']

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export interface ExportWork {
  title: string
  author: string
  authorRole: string
  template: string
  theme: string
  pdfConfirmedAt: string | null
  shareCode: string
}

export interface ExportChapter {
  id: string
  no: string
  title: string
  intro: string
  contentHtml: string
  words: number
  illustrationUrl: string
  audioStatus: string
  audioUrl: string
  audioDuration: string
}

export interface ExportErrata {
  chapter: string
  location: string
  type: string
  quote: string
  suggestion: string
}

function highlightInHtml(html: string, quote: string, no: number): { html: string; hit: boolean } {
  const key = quote.replace(/[…\s]+$/g, '').slice(0, 14)
  if (!key) return { html, hit: false }
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(?![^<]*>)(${escaped})`)
  if (!re.test(html)) return { html, hit: false }
  return {
    html: html.replace(re, `<mark class="q">$1</mark><sup class="no">${no}</sup>`),
    hit: true,
  }
}

export function buildServerAnnotatedHtml(
  work: ExportWork,
  chapters: ExportChapter[],
  errata: ExportErrata[]
): string {
  const time = new Date().toLocaleString('zh-CN', { hour12: false })
  let seq = 0
  let unlocated = 0

  const chapterHtml = chapters
    .map((ch) => {
      const chNotes = errata.filter(
        (e) => e.chapter.includes(ch.no) || e.chapter.includes(ch.title)
      )
      let body = ch.contentHtml || `<p class="empty">（本章尚未编纂正文）</p>`
      const located = chNotes.map((e) => {
        const no = ++seq
        const res = highlightInHtml(body, e.quote, no)
        body = res.html
        if (!res.hit) unlocated++
        return { ...e, no, hit: res.hit }
      })

      const notesHtml = located.length
        ? `<aside class="notes">
            <div class="notes-head">本章审校批注（${located.length} 处）</div>
            <ol>${located
              .map(
                (n) => `<li>
                  <div class="note-meta">
                    <span class="no">${n.no}</span>
                    <span class="tag">${escapeHtml(n.type)}</span>
                    <span>${escapeHtml(n.location)}</span>
                    ${n.hit ? '' : '<span class="flag">正文未定位到原句</span>'}
                  </div>
                  <div class="quote">原句：${escapeHtml(n.quote)}</div>
                  <div class="sug">建议：${escapeHtml(n.suggestion)}</div>
                </li>`
              )
              .join('')}</ol>
          </aside>`
        : '<div class="notes-empty">本章未发现需修订问题。</div>'

      return `<section class="ch">
        <div class="ch-head">${escapeHtml(ch.no)} · ${escapeHtml(ch.title)}</div>
        <article class="body">${body}</article>
        ${notesHtml}
      </section>`
    })
    .join('\n')

  const byType = TYPE_ORDER.map((t) => ({
    t,
    n: errata.filter((e) => e.type === t).length,
  })).filter((x) => x.n > 0)

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>《${escapeHtml(work.title)}》审校批注稿</title>
<style>
  body { margin: 0 auto; max-width: 780px; padding: 36px 28px 60px; background: #fbf9f4; color: #2b2620; font: 15px/1.9 "Songti SC","Noto Serif SC",serif; }
  header { border-bottom: 2px solid #2b2620; padding-bottom: 16px; margin-bottom: 28px; }
  header h1 { margin: 0 0 8px; font-size: 24px; }
  .meta { color: #6e655a; font-size: 13px; }
  .stats { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; font-size: 12px; }
  .stats span { border: 1px solid #e6dfd1; border-radius: 3px; padding: 2px 8px; background: #fff; }
  section.ch { margin-bottom: 36px; padding-bottom: 24px; border-bottom: 1px dashed #e6dfd1; }
  .ch-head { font-size: 12px; letter-spacing: 0.1em; color: #a63d2a; margin-bottom: 10px; }
  article.body p { text-indent: 2em; margin: 10px 0; }
  article.body blockquote { margin: 12px 0; padding: 10px 14px; border-left: 3px solid #d9c9a8; background: #f6f1e6; color: #5c5346; font-size: 13.5px; }
  mark.q { background: #fff0c2; border-bottom: 2px solid #c9861f; padding: 0 2px; }
  sup.no { display: inline-flex; min-width: 16px; height: 16px; align-items: center; justify-content: center; margin-left: 2px; border-radius: 99px; background: #a63d2a; color: #fff; font: 600 10px/1 sans-serif; }
  .notes { margin-top: 20px; border: 1px solid #e6dfd1; border-radius: 6px; background: #fff; padding: 14px 18px; font-family: sans-serif; font-size: 13px; }
  .notes-head { font-weight: 600; margin-bottom: 10px; }
  .notes ol { list-style: none; margin: 0; padding: 0; }
  .notes li { padding: 8px 0; border-top: 1px solid #f0eadc; }
  .notes li:first-of-type { border-top: 0; }
  .note-meta { display: flex; align-items: center; gap: 8px; color: #6e655a; font-size: 12px; }
  .note-meta .no { display: inline-flex; width: 18px; height: 18px; align-items: center; justify-content: center; border-radius: 50%; background: #a63d2a; color: #fff; font-size: 11px; }
  .tag { border: 1px solid #ddd0b6; border-radius: 3px; padding: 0 5px; }
  .flag { color: #9a5a12; border: 1px solid #e8d3ad; background: #fdf5e5; border-radius: 3px; padding: 0 5px; }
  footer { margin-top: 32px; padding-top: 14px; border-top: 1px solid #e6dfd1; color: #6e655a; font-size: 12px; }
  @media print { body { background: #fff; padding: 0; max-width: none; font-size: 12pt; } }
</style>
</head>
<body>
<header>
  <h1>《${escapeHtml(work.title)}》审校批注稿</h1>
  <div class="meta">作者：${escapeHtml(work.author)} · ${escapeHtml(work.authorRole)}<br/>审校范围：全书 ${chapters.length} 章 · 共 ${errata.length} 处批注 · 生成时间 ${time}</div>
  <div class="stats">${byType.map((x) => `<span>${x.t} ${x.n}</span>`).join('')}<span>版本：终稿送审版</span></div>
</header>
${chapterHtml}
<footer>说明：本批注稿由苏报墨宝智能审校生成，可直接打印或另存为 PDF。${unlocated ? `（有 ${unlocated} 处批注原句未在节选中定位，请对照原稿核对。）` : ''}</footer>
</body>
</html>`
}

export function buildBookPrintHtml(work: ExportWork, chapters: ExportChapter[]): string {
  const toc = chapters
    .map((c) => `<li><span>${escapeHtml(c.no)}</span><strong>${escapeHtml(c.title)}</strong><span class="w">${c.words.toLocaleString()} 字</span></li>`)
    .join('')

  const body = chapters
    .map(
      (c) => `<section class="chapter">
        <div class="ch-no">${escapeHtml(c.no)}</div>
        <h2>${escapeHtml(c.title)}</h2>
        ${c.intro ? `<p class="intro">${escapeHtml(c.intro)}</p>` : ''}
        <div class="content">${c.contentHtml || '<p>（本章待补全正文）</p>'}</div>
      </section>`
    )
    .join('\n')

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>《${escapeHtml(work.title)}》数字成书排版稿</title>
<style>
  @page { size: A5; margin: 22mm 18mm; }
  body { margin: 0 auto; max-width: 720px; padding: 40px 32px; background: #fbf9f4; color: #24201c; font: 15px/1.95 "Songti SC","Noto Serif SC",serif; }
  .cover { min-height: 460px; display: flex; flex-direction: column; justify-content: space-between; padding: 48px 40px; border: 1px solid #e2d8c5; background: #fffdfa; margin-bottom: 48px; page-break-after: always; }
  .seal { display: inline-block; padding: 4px 10px; background: #a63d2a; color: #fff; font-size: 13px; letter-spacing: 0.2em; }
  .cover h1 { font-size: 36px; margin: 24px 0 12px; letter-spacing: 0.08em; }
  .cover .sub { color: #6e655a; font-size: 15px; }
  .toc { margin-bottom: 48px; page-break-after: always; }
  .toc h2 { font-size: 20px; border-bottom: 1px solid #24201c; padding-bottom: 8px; }
  .toc ul { list-style: none; padding: 0; }
  .toc li { display: flex; gap: 14px; padding: 10px 0; border-bottom: 1px dashed #e2d8c5; font-size: 14px; }
  .toc .w { margin-left: auto; color: #7a7064; }
  .chapter { margin-bottom: 56px; page-break-before: always; }
  .ch-no { font-size: 12px; color: #a63d2a; letter-spacing: 0.16em; }
  .chapter h2 { font-size: 24px; margin: 6px 0 14px; }
  .intro { padding: 12px 16px; border-left: 3px solid #d4c4a4; background: #f6f1e6; color: #5c5346; font-size: 14px; }
  .content p { text-indent: 2em; margin: 10px 0; }
  .content h3 { font-size: 17px; margin: 22px 0 8px; }
  @media print { body { background: #fff; padding: 0; max-width: none; } .cover { border: none; } }
</style>
</head>
<body>
  <section class="cover">
    <div><span class="seal">苏报墨宝 · 数字出版</span></div>
    <div>
      <h1>${escapeHtml(work.title)}</h1>
      <p class="sub">${escapeHtml(work.author)} · ${escapeHtml(work.authorRole)}</p>
      <p class="sub">${escapeHtml(work.theme)}</p>
    </div>
    <div class="sub">体裁：${escapeHtml(work.template)} · 打印或另存为 PDF 即可获得成书版式</div>
  </section>
  <section class="toc">
    <h2>目 录</h2>
    <ul>${toc}</ul>
  </section>
  ${body}
</body>
</html>`
}

export function createDeliverablesZipStream(
  work: ExportWork,
  chapters: ExportChapter[],
  errata: ExportErrata[],
  coverImageUrl: string
): PassThrough {
  const pass = new PassThrough()
  const archive = archiver('zip', { zlib: { level: 6 } })
  archive.pipe(pass)

  archive.append(buildBookPrintHtml(work, chapters), {
    name: `01-《${work.title}》图文成书排版稿（打印另存PDF）.html`,
  })
  archive.append(buildServerAnnotatedHtml(work, chapters, errata), {
    name: `02-《${work.title}》审校批注稿.html`,
  })

  const plainBook = chapters
    .map((c) => `${c.no} ${c.title}\n\n${c.contentHtml.replace(/<[^>]+>/g, '\n').replace(/\n{2,}/g, '\n\n').trim()}`)
    .join('\n\n────────────────────────\n\n')
  archive.append(plainBook, { name: `03-《${work.title}》全书纯文本.txt` })

  const readyAudioCount = chapters.filter((c) => c.audioStatus === 'ready' && c.audioUrl).length
  const manifest = `《${work.title}》成果交付清单
作者：${work.author} · ${work.authorRole}
模板：${work.template}
章节数：${chapters.length} 章
有声章节：${readyAudioCount} / ${chapters.length} 章已合成
审校批注：${errata.length} 处
PDF 版本确认：${work.pdfConfirmedAt || '待确认'}
H5 分享码：${work.shareCode}
打包时间：${new Date().toLocaleString('zh-CN', { hour12: false })}
`
  archive.append(manifest, { name: '04-成果交付清单.txt' })

  // 打包真实音频文件
  chapters.forEach((ch, idx) => {
    if (!ch.audioUrl) return
    const diskPath = resolveUploadPath(ch.audioUrl)
    if (diskPath && fs.existsSync(diskPath)) {
      const ext = path.extname(diskPath) || '.mp3'
      archive.file(diskPath, {
        name: `audio/${String(idx + 1).padStart(2, '0')}-${ch.no}-${ch.title}${ext}`,
      })
    }
  })

  // 打包封面与章节插画
  const addImage = (url: string, targetName: string) => {
    if (!url) return
    let diskPath = resolveUploadPath(url)
    if (!diskPath && url.startsWith('./images/')) {
      diskPath = path.join(config.publicDir, url.replace(/^\.\//, ''))
    }
    if (diskPath && fs.existsSync(diskPath)) {
      const ext = path.extname(diskPath) || '.jpg'
      archive.file(diskPath, { name: `images/${targetName}${ext}` })
    }
  }
  addImage(coverImageUrl, 'cover')
  chapters.forEach((ch, idx) => {
    if (ch.illustrationUrl) {
      addImage(ch.illustrationUrl, `chapter-${String(idx + 1).padStart(2, '0')}`)
    }
  })

  archive.finalize().catch((err) => pass.destroy(err))
  return pass
}
