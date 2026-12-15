import type { Material, Chapter, ErrataItem, WorkInfo } from '@/types'
import { assetUrl } from '@/lib/asset'

/* ────────────────────────────────────────────────────────────
   演示作品：一位退休记者的新闻作品集
   说明：全书字数、章字数、有声时长、PDF 页数全部由篇目明细汇总，
   不写死绝对值，保证「首页统计 / 章节卡片 / 审校 / 交付」四处口径一致。
   ──────────────────────────────────────────────────────────── */

/** 合成语音朗读速度（字/分钟），用于由字数推算章节音频时长 */
const WORDS_PER_MINUTE = 250

export const materials: Material[] = [
  { id: 'm01', title: '观前街的清晨：老字号的第一炉蟹壳黄', date: '1992-04-18', words: 2400, source: 'DOCX', tags: ['市井', '老字号'], chapterId: 'c1' },
  { id: 'm02', title: '平江路记事：一条古巷的三十年', date: '1996-09-02', words: 3800, source: 'DOCX', tags: ['古巷', '城市变迁'], chapterId: 'c1' },
  { id: 'm03', title: '山塘夜泊：水巷人家的灯火', date: '1998-06-21', words: 2100, source: 'PDF', tags: ['古巷', '水乡'], chapterId: 'c1' },
  { id: 'm04', title: '评弹艺人金丽生：弦索声里五十年', date: '2001-11-05', words: 4200, source: 'DOCX', tags: ['人物', '非遗'], chapterId: 'c2' },
  { id: 'm05', title: '缂丝传人王金山：一寸缂丝一寸金', date: '2003-03-14', words: 3600, source: 'DOCX', tags: ['人物', '非遗'], chapterId: 'c2' },
  { id: 'm06', title: '陆巷古村的老茶客', date: '2005-08-30', words: 1800, source: 'TXT', tags: ['人物', '市井'], chapterId: 'c2' },
  { id: 'm07', title: '园区奠基那一天：从水田到新城', date: '1994-05-12', words: 3200, source: 'PDF', tags: ['城市变迁', '园区'], chapterId: 'c3' },
  { id: 'm08', title: '金鸡湖畔：一座新城的生长年轮', date: '2009-10-01', words: 4500, source: 'DOCX', tags: ['城市变迁', '园区'], chapterId: 'c3' },
  { id: 'm09', title: '轨道上的苏州：地铁一号线通车记', date: '2012-04-28', words: 2800, source: 'DOCX', tags: ['城市变迁', '交通'], chapterId: 'c3' },
  { id: 'm10', title: '葑门横街的菜市场（1997年稿）', date: '1997-03-08', words: 1900, source: 'DOCX', tags: ['市井'], duplicated: true },
  { id: 'm11', title: '葑门横街：一街烟火半城鲜（2004年重写稿）', date: '2004-06-17', words: 2600, source: 'DOCX', tags: ['市井', '美食'], duplicated: true, chapterId: 'c4' },
  { id: 'm12', title: '冬至大如年：苏州人的一碗冬酿酒', date: '2010-12-21', words: 2200, source: 'TXT', tags: ['美食', '民俗'], chapterId: 'c4' },
  { id: 'm13', title: '一碗枫镇大肉面的夏天', date: '2013-07-09', words: 2000, source: 'DOCX', tags: ['美食'], chapterId: 'c4' },
  { id: 'm14', title: '网师园夜花园：月到风来亭上听箫', date: '2015-04-26', words: 2400, source: 'DOCX', tags: ['园林', '文旅'], chapterId: 'c5' },
  { id: 'm15', title: '拙政园的四时：一位园艺师的守望', date: '2018-09-15', words: 3900, source: 'DOCX', tags: ['园林', '人物'], chapterId: 'c5' },
  { id: 'm16', title: '博物馆西馆开馆记：吴地遗珍的新家', date: '2021-09-29', words: 3100, source: 'DOCX', tags: ['文旅', '城市变迁'], chapterId: 'c5' },
]

/** 章节 → 已归属篇目 */
const chapterArticleIds: Record<string, string[]> = {
  c1: ['m01', 'm02', 'm03'],
  c2: ['m04', 'm05', 'm06'],
  c3: ['m07', 'm08', 'm09'],
  c4: ['m11', 'm12', 'm13'],
  c5: ['m14', 'm15', 'm16'],
}

const wordsOf = (ids: string[]) =>
  materials.filter((m) => ids.includes(m.id)).reduce((sum, m) => sum + m.words, 0)

/** 字数 → 音频时长（mm:ss），按 250 字/分钟估算 */
const audioOf = (words: number) => {
  const seconds = Math.round((words / WORDS_PER_MINUTE) * 60)
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

const chapterWords = Object.fromEntries(
  Object.entries(chapterArticleIds).map(([id, ids]) => [id, wordsOf(ids)])
) as Record<string, number>

export const chapters: Chapter[] = [
  {
    id: 'c1', no: '第一章', title: '巷陌光阴', words: chapterWords.c1,
    intro: '从观前街的晨雾到山塘的灯火，古巷是苏州最深的家底。本章收录三篇跨越九十年代的报道，记录老街在时代中的呼吸。',
    audio: { duration: audioOf(chapterWords.c1), status: 'ready' }, illustration: '水巷·晨', illustrationImg: assetUrl('images/ill-canal.jpg'),
  },
  {
    id: 'c2', no: '第二章', title: '手上有活', words: chapterWords.c2,
    intro: '评弹、缂丝、茶事——手艺人的一生，就是把一件事做到极致。三位受访者的故事，是这座城市的另一种编年史。',
    audio: { duration: audioOf(chapterWords.c2), status: 'ready' }, illustration: '书场·弦', illustrationImg: assetUrl('images/ill-pingtan.jpg'),
  },
  {
    id: 'c3', no: '第三章', title: '新城生长', words: chapterWords.c3,
    intro: '1994年的水田，2009年的湖东，2012年的地铁。三篇现场报道连起来，是一部苏州园区的微观建设史。',
    audio: { duration: audioOf(chapterWords.c3), status: 'ready' }, illustration: '湖畔·城', illustrationImg: assetUrl('images/ill-city.jpg'),
  },
  {
    id: 'c4', no: '第四章', title: '烟火滋味', words: chapterWords.c4,
    intro: '菜市场的吆喝、冬至的冬酿酒、夏天的枫镇大肉面。苏州人的日子，是用味道记住的。',
    audio: { duration: audioOf(chapterWords.c4), status: 'pending' }, illustration: '横街·市', illustrationImg: assetUrl('images/ill-market.jpg'),
  },
  {
    id: 'c5', no: '第五章', title: '园冶新声', words: chapterWords.c5,
    intro: '园林没有老去，它只是换了一种方式与人相处。从夜花园到博物馆西馆，古典正在发出新声。',
    audio: { duration: audioOf(chapterWords.c5), status: 'ready' }, illustration: '夜园·月', illustrationImg: assetUrl('images/ill-garden.jpg'),
  },
]

/** 全书统计：一律从篇目与章节汇总 */
const assignedArticles = materials.filter((m) => m.chapterId)
const totalWords = assignedArticles.reduce((sum, m) => sum + m.words, 0)
const totalSeconds = chapters.reduce((sum, c) => {
  const [mm, ss] = (c.audio?.duration ?? '00:00').split(':').map(Number)
  return sum + mm * 60 + ss
}, 0)

export const work: WorkInfo = {
  title: '街巷深处的苏州',
  author: '沈砚秋',
  authorRole: '退休记者 · 从业三十八年',
  template: '新闻作品集',
  theme: '以城市变迁为线索，整理1988—2024年间的新闻报道与人物访谈',
  stats: {
    articles: assignedArticles.length,
    words: `${(totalWords / 10000).toFixed(1)}万字`,
    wordsNum: totalWords,
    chapters: chapters.length,
    audioMinutes: Math.round(totalSeconds / 60),
  },
}

/** 数字成品规格：按全书字数推算正文页，避免固定页数与字数脱节 */
export const bookMeta = {
  pdfPages: Math.round(totalWords / 650) + 5 + 2, // 正文页 + 插图页 + 封面/版权页
  pdfMB: '13.8',
}

export const errataSeed: ErrataItem[] = [
  { id: 'e1', chapter: '第一章 · 巷陌光阴', location: '第3段', type: '字词标点', quote: '蟹壳黄在炉膛里滋滋作响，香气四溢。', suggestion: '“滋滋作响”口语化程度较高，建议改为“在炉膛里渐渐鼓起，香气漫出店门”。', status: 'pending' },
  { id: 'e2', chapter: '第一章 · 巷陌光阴', location: '第7段', type: '事实疑点', quote: '平江路全长一千六百米……', suggestion: '平江路公开资料多记为1606米，建议作者核实精确数值后统一表述。', status: 'pending' },
  { id: 'e3', chapter: '第二章 · 手上有活', location: '第2段', type: '表述一致性', quote: '金丽生先生一九九一年入行', suggestion: '同一人物在第五章写作“1991年”，全稿数字用法应统一为阿拉伯数字。', status: 'pending' },
  { id: 'e4', chapter: '第二章 · 手上有活', location: '第11段', type: '字词标点', quote: '缂丝工艺“通经断纬”，可谓“寸缕寸金”……', suggestion: '引号内“寸缕寸金”与前文“一寸缂丝一寸金”表述不一，建议统一并注明出处。', status: 'pending' },
  { id: 'e5', chapter: '第三章 · 新城生长', location: '第5段', type: '事实疑点', quote: '园区首期开发面积八平方公里', suggestion: '1994年首期启动面积公开报道为8平方公里，建议标注数据来源（管委会志/当年报道）。', status: 'pending' },
  { id: 'e6', chapter: '第四章 · 烟火滋味', location: '第4段', type: '体例格式', quote: '冬酿酒，又叫“桂花冬酿”，是老苏州的时令物', suggestion: '本章各篇开头体例不一，建议统一为“节气/时令—事物—由头”的引子格式。', status: 'pending' },
  { id: 'e7', chapter: '第五章 · 园冶新声', location: '第6段', type: '导向风险', quote: '夜花园票价不菲，却依然一票难求', suggestion: '“票价不菲”带主观评价，建议改为客观表述“夜花园演出票供不应求”。', status: 'pending' },
  { id: 'e8', chapter: '第五章 · 园冶新声', location: '第9段', type: '字词标点', quote: '吴地遗珍，蔚为大观。', suggestion: '“蔚为大观”全书出现三次，建议此处替换以避免重复。', status: 'pending' },
]

export const coverCandidates = [
  { id: 'v1', name: '水墨巷影', img: assetUrl('images/cover-ink.jpg'), palette: ['#2f3a3d', '#8fa6a0', '#e9e2d4'], desc: '青灰水巷，留白写意' },
  { id: 'v2', name: '朱印报章', img: assetUrl('images/cover-red.jpg'), palette: ['#a63d2a', '#d9c9a8', '#2b2620'], desc: '朱砂题签，报纸肌理' },
  { id: 'v3', name: '夜园灯影', img: assetUrl('images/cover-night.jpg'), palette: ['#1f2a44', '#c8a165', '#ece5d8'], desc: '靛蓝夜色，暖金灯火' },
]
