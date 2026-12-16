import mammoth from 'mammoth'

export interface ParsedDocument {
  title: string
  source: 'TXT' | 'DOCX' | 'MD' | 'DOC'
  content: string
  words: number
  tags: string[]
}

const TAG_RULES: Array<{ tag: string; keywords: RegExp }> = [
  { tag: '人物', keywords: /先生|女士|老人|老师傅|传人|采访|回忆|母亲|父亲/ },
  { tag: '市井', keywords: /菜市场|街坊|茶客|早点|小巷|老字号|烟火/ },
  { tag: '城市变迁', keywords: /变迁|发展|规划|新城|地铁|建设|改革开放|园区/ },
  { tag: '美食', keywords: /美食|味道|酒|面|酥|菜|灶台|汤|点心/ },
  { tag: '非遗', keywords: /评弹|缂丝|非遗|戏曲|手艺|工匠|刺绣|传统工艺/ },
  { tag: '园林', keywords: /园林|花园|亭台|水乡|古桥|运河|博物馆/ },
  { tag: '纪实', keywords: /报道|现场|记者|记录|档案|年代|日记/ },
]

function decodeTextBuffer(buffer: Buffer): string {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buffer)
  // 若出现大量替换字符，尝试 GB18030（常见于中文 Windows 文本稿件）
  const replacementCount = (utf8.match(/\uFFFD/g) ?? []).length
  if (replacementCount > 4) {
    try {
      return new TextDecoder('gb18030').decode(buffer)
    } catch {
      return utf8
    }
  }
  return utf8
}

export function countPlainWords(text: string): number {
  return text.replace(/\s+/g, '').length
}

export function inferTags(title: string, content: string): string[] {
  const sample = `${title}\n${content.slice(0, 1500)}`
  const matched = TAG_RULES.filter((r) => r.keywords.test(sample)).map((r) => r.tag)
  return matched.length ? matched.slice(0, 3) : ['新导入']
}

export async function parseMaterialFile(filename: string, buffer: Buffer): Promise<ParsedDocument> {
  const lower = filename.toLowerCase()
  const title = filename.replace(/\.[^.]+$/, '').trim() || '未命名稿件'

  let content = ''
  let source: ParsedDocument['source'] = 'TXT'

  if (lower.endsWith('.docx')) {
    source = 'DOCX'
    const res = await mammoth.extractRawText({ buffer })
    content = res.value.trim()
  } else if (lower.endsWith('.md')) {
    source = 'MD'
    content = decodeTextBuffer(buffer).trim()
  } else if (lower.endsWith('.doc')) {
    source = 'DOC'
    content = decodeTextBuffer(buffer).replace(/[^\u4e00-\u9fa5\u3000-\u303F\uFF00-\uFFEF\w\s.,;:!?'"()\-—《》“”‘’]/g, ' ').replace(/\s{2,}/g, '\n').trim()
  } else {
    source = 'TXT'
    content = decodeTextBuffer(buffer).trim()
  }

  if (!content) {
    content = `（已载入文件 ${filename}，未提取到纯文本正文）`
  }

  return {
    title,
    source,
    content,
    words: countPlainWords(content),
    tags: inferTags(title, content),
  }
}

/** 基于中文二元组 Jaccard 相似度进行真实查重 */
function toBigrams(text: string): Set<string> {
  const clean = text.replace(/[\s\p{P}\p{S}]+/gu, '').slice(0, 2000)
  const set = new Set<string>()
  for (let i = 0; i < clean.length - 1; i++) {
    set.add(clean.slice(i, i + 2))
  }
  return set
}

export function detectDuplicate(
  candidateTitle: string,
  candidateContent: string,
  existing: Array<{ title: string; content: string }>
): boolean {
  const candSet = toBigrams(`${candidateTitle}${candidateContent}`)
  if (candSet.size < 6) return false

  for (const item of existing) {
    if (item.title.trim() === candidateTitle.trim()) return true
    const otherSet = toBigrams(`${item.title}${item.content}`)
    if (otherSet.size < 6) continue
    let overlap = 0
    for (const bg of candSet) {
      if (otherSet.has(bg)) overlap++
    }
    const union = candSet.size + otherSet.size - overlap
    if (union > 0 && overlap / union >= 0.45) {
      return true
    }
  }
  return false
}
