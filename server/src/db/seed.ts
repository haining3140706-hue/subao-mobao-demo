import crypto from 'node:crypto'
import { getDb } from './index.js'
import {
  chapters,
  chapterVersions,
  coverCandidates,
  materials,
  works,
} from './schema.js'

export const countWords = (htmlOrText: string) =>
  htmlOrText.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\s/g, '').length

export const genId = (prefix: string) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`
export const genShareCode = () => crypto.randomBytes(4).toString('hex')

const SEED_MATERIALS = [
  { key: 'm01', title: '观前街的清晨：老字号的第一炉蟹壳黄', date: '1992-04-18', words: 2400, source: 'DOCX', tags: ['市井', '老字号'], chapterKey: 'c1', recycled: false, duplicated: false },
  { key: 'm02', title: '平江路记事：一条古巷的三十年', date: '1996-09-02', words: 3800, source: 'DOCX', tags: ['古巷', '城市变迁'], chapterKey: 'c1', recycled: false, duplicated: false },
  { key: 'm03', title: '山塘夜泊：水巷人家的灯火', date: '1998-06-21', words: 2100, source: 'PDF', tags: ['古巷', '水乡'], chapterKey: 'c1', recycled: false, duplicated: false },
  { key: 'm04', title: '评弹艺人金丽生：弦索声里五十年', date: '2001-11-05', words: 4200, source: 'DOCX', tags: ['人物', '非遗'], chapterKey: 'c2', recycled: false, duplicated: false },
  { key: 'm05', title: '缂丝传人王金山：一寸缂丝一寸金', date: '2003-03-14', words: 3600, source: 'DOCX', tags: ['人物', '非遗'], chapterKey: 'c2', recycled: false, duplicated: false },
  { key: 'm06', title: '陆巷古村的老茶客', date: '2005-08-30', words: 1800, source: 'TXT', tags: ['人物', '市井'], chapterKey: 'c2', recycled: false, duplicated: false },
  { key: 'm07', title: '园区奠基那一天：从水田到新城', date: '1994-05-12', words: 3200, source: 'PDF', tags: ['城市变迁', '园区'], chapterKey: 'c3', recycled: false, duplicated: false },
  { key: 'm08', title: '金鸡湖畔：一座新城的生长年轮', date: '2009-10-01', words: 4500, source: 'DOCX', tags: ['城市变迁', '园区'], chapterKey: 'c3', recycled: false, duplicated: false },
  { key: 'm09', title: '轨道上的苏州：地铁一号线通车记', date: '2012-04-28', words: 2800, source: 'DOCX', tags: ['城市变迁', '交通'], chapterKey: 'c3', recycled: false, duplicated: false },
  { key: 'm10', title: '葑门横街的菜市场（1997年稿）', date: '1997-03-08', words: 1900, source: 'DOCX', tags: ['市井'], chapterKey: null, recycled: true, duplicated: true },
  { key: 'm11', title: '葑门横街：一街烟火半城鲜（2004年重写稿）', date: '2004-06-17', words: 2600, source: 'DOCX', tags: ['市井', '美食'], chapterKey: 'c4', recycled: false, duplicated: true },
  { key: 'm12', title: '冬至大如年：苏州人的一碗冬酿酒', date: '2010-12-21', words: 2200, source: 'TXT', tags: ['美食', '民俗'], chapterKey: 'c4', recycled: false, duplicated: false },
  { key: 'm13', title: '一碗枫镇大肉面的夏天', date: '2013-07-09', words: 2000, source: 'DOCX', tags: ['美食'], chapterKey: 'c4', recycled: false, duplicated: false },
  { key: 'm14', title: '网师园夜花园：月到风来亭上听箫', date: '2015-04-26', words: 2400, source: 'DOCX', tags: ['园林', '文旅'], chapterKey: 'c5', recycled: false, duplicated: false },
  { key: 'm15', title: '拙政园的四时：一位园艺师的守望', date: '2018-09-15', words: 3900, source: 'DOCX', tags: ['园林', '人物'], chapterKey: 'c5', recycled: false, duplicated: false },
  { key: 'm16', title: '博物馆西馆开馆记：吴地遗珍的新家', date: '2021-09-29', words: 3100, source: 'DOCX', tags: ['文旅', '城市变迁'], chapterKey: 'c5', recycled: false, duplicated: false },
]

const SEED_CHAPTERS = [
  {
    key: 'c1',
    no: '第一章',
    title: '巷陌光阴',
    intro: '从观前街的晨雾到山塘的灯火，古巷是苏州最深的家底。本章收录三篇跨越九十年代的报道，记录老街在时代中的呼吸。',
    illustrationLabel: '水巷·晨',
    illustrationUrl: './images/ill-canal.jpg',
    contentHtml: `<h2>第一章 巷陌光阴</h2><blockquote>章节导读（AI 草拟 · 作者已确认）：从观前街的晨雾到山塘的灯火，古巷是苏州最深的家底。本章收录三篇跨越九十年代的报道，记录老街在时代中的呼吸。</blockquote><h3>观前街的清晨：老字号的第一炉蟹壳黄</h3><p>凌晨四点半，观前街还浸在青灰色的天光里。采芝斋后厨的灯已经亮了，老师傅把醒好的面团揪成小剂，抹上油酥，一层层擀开——蟹壳黄起酥的全部秘密，靠的是手上的分寸，不是配方。</p><p>第一炉出炉是五点二十。炉门一开，蟹壳黄在炉膛里滋滋作响，香气四溢。等在门口的老茶客往前进了一步，说这口酥要从热的时候吃起，凉了就少了一半的魂。</p><h3>平江路记事：一条古巷的三十年</h3><p>清晨六点，平江河上的雾还没有散。摇橹的周阿婆已经从钮家巷的河埠头出发，橹声欸乃，惊起两岸人家檐下的一串鸟鸣。这条八百年前就躺在《平江图》上的古巷，醒得比整个城市都早。</p><p>1996年的平江路，还没有今天这么多的游客。临河的屋子里住的是老住户，煤球炉的白烟从烟囱里一缕缕升起来，混着早点铺子生煎馒头的香气。平江路全长一千六百米，两侧的巷弄像鱼骨一样支出去，每一条都有一个说得出由头的名字。</p><p>变化是从上世纪八十年代末开始的。先是自来水进了户，河埠头淘米洗菜的景象渐渐少了；后来有线电视的线拉进了巷，屋檐上多了一排排“鱼骨天线”。老住户们一边念叨着“从前”，一边把日子过成了新的样子。</p>`,
  },
  {
    key: 'c2',
    no: '第二章',
    title: '手上有活',
    intro: '评弹、缂丝、茶事——手艺人的一生，就是把一件事做到极致。三位受访者的故事，是这座城市的另一种编年史。',
    illustrationLabel: '书场·弦',
    illustrationUrl: './images/ill-pingtan.jpg',
    contentHtml: `<h2>第二章 手上有活</h2><blockquote>章节导读（AI 草拟 · 作者已确认）：评弹、缂丝、茶事——手艺人的一生，就是把一件事做到极致。</blockquote><h3>评弹艺人金丽生：弦索声里五十年</h3><p>书场的灯暗下来，琵琶一响，满堂就静了。金丽生先生抱弦而坐，开口一句“良辰美景奈何天”，把五十年的光阴都唱进了弦索里。</p><p>金丽生先生一九九一年入行，跟着师父跑码头，一天三场，一年三百多天在船上和书场之间。他说评弹最难的不是唱，是“说”——一句书要说得住人，靠的是分寸和烟火气。</p><p>“说书先学说人。”这句话他在采访里重复了三遍。</p><h3>缂丝传人王金山：一寸缂丝一寸金</h3><p>缂丝机占了半间屋子，经线绷得像琴弦。梭子手里来回穿，一天下来能织出的不过寸许。缂丝工艺“通经断纬”，可谓“寸缕寸金”，这八个字在行里说了几百年。</p><p>他给我看一件正在织的山水，远山的层次靠几十种色线一点点换。“机器织得快，可它不会看。”他说，缂丝的手艺，一半在线，一半在眼睛。</p>`,
  },
  {
    key: 'c3',
    no: '第三章',
    title: '新城生长',
    intro: '1994年的水田，2009年的湖东，2012年的地铁。三篇现场报道连起来，是一部苏州园区的微观建设史。',
    illustrationLabel: '湖畔·城',
    illustrationUrl: './images/ill-city.jpg',
    contentHtml: `<h2>第三章 新城生长</h2><blockquote>章节导读（AI 草拟 · 作者已确认）：三篇现场报道连起来，是一部苏州园区的微观建设史。</blockquote><h3>园区奠基那一天：从水田到新城</h3><p>1994年5月12日，金鸡湖东岸的水田边上，打桩机的声音第一次响起来。站在田埂上看热闹的老农不会想到，脚下这片种了几百年稻子的土地，将长出一座新城。</p><p>当时的规划图上画着方格路网和绿地。园区首期开发面积八平方公里，测绘的技术员说，他们把第一根桩打下去的时候，周围还有青蛙叫。</p><h3>轨道上的苏州：地铁一号线通车记</h3><p>2012年4月28日清晨，一号线首班车从木渎发出。从木渎到钟南街，全程四十分钟，这条线把老城的园林和新城的园区连了起来，也把两种生活节奏放进同一节车厢。</p>`,
  },
  {
    key: 'c4',
    no: '第四章',
    title: '烟火滋味',
    intro: '菜市场的吆喝、冬至的冬酿酒、夏天的枫镇大肉面。苏州人的日子，是用味道记住的。',
    illustrationLabel: '横街·市',
    illustrationUrl: './images/ill-market.jpg',
    contentHtml: `<h2>第四章 烟火滋味</h2><blockquote>章节导读（AI 草拟 · 作者已确认）：苏州人的日子，是用味道记住的。</blockquote><h3>葑门横街：一街烟火半城鲜</h3><p>天刚亮，葑门横街就活了。卖水八仙的摊子一字排开，鸡头米、茭白、水红菱还带着塘里的凉气。老街坊买菜不问价，先问一句“今朝阿新鲜”。</p><p>这条街从东到西三百来米，却有四十多个摊位。哪家的青菜嫩、哪家的虾活，买菜的人心里有本账。</p><h3>冬至大如年：苏州人的一碗冬酿酒</h3><p>冬至前一周，元大昌门口的队伍从柜台排到街上。冬酿酒，又叫“桂花冬酿”，是老苏州的时令物，酒色浅金，桂花浮在上面，甜里带一点酒气。</p><p>苏州人说“冬至大如年”。这一天要祭祖、要吃冬至团、要喝冬酿酒。一位排队的阿姨说，她小时候是拿搪瓷杯来打的，现在杯子换了，队伍还是这么长。</p>`,
  },
  {
    key: 'c5',
    no: '第五章',
    title: '园冶新声',
    intro: '园林没有老去，它只是换了一种方式与人相处。从夜花园到博物馆西馆，古典正在发出新声。',
    illustrationLabel: '夜园·月',
    illustrationUrl: './images/ill-garden.jpg',
    contentHtml: `<h2>第五章 园冶新声</h2><blockquote>章节导读（AI 草拟 · 作者已确认）：园林没有老去，它只是换了一种方式与人相处。</blockquote><h3>网师园夜花园：月到风来亭上听箫</h3><p>入夜的网师园是另一座园子。月到风来亭畔，一管箫声贴着水面过来，游客放轻了脚步。夜花园票价不菲，却依然一票难求，旺季的场次提前两周就订满。</p><p>吹箫的是位年轻人。他说白天这里是游客拍照的地方，晚上才有“月到风来”的意思——风从水面过来，箫声散在池子上，园子就活了。</p><h3>博物馆西馆开馆记：吴地遗珍的新家</h3><p>2021年9月，苏州博物馆西馆开馆。展厅里，一件春秋时期的吴王夫差剑安静地躺在恒温柜中，剑身的菱形暗纹在灯下像水波。吴地遗珍，蔚为大观。</p><p>西馆的意义不只是多了一个展馆。它把吴地几千年的器物从库房里请出来，按时间排成一条可以走完的线。</p>`,
  },
]

const SEED_COVERS = [
  { key: 'v1', name: '水墨巷影', desc: '青灰水巷，留白写意', palette: ['#2f3a3d', '#8fa6a0', '#e9e2d4'], imageUrl: './images/cover-ink.jpg' },
  { key: 'v2', name: '朱印报章', desc: '朱砂题签，报纸肌理', palette: ['#a63d2a', '#d9c9a8', '#2b2620'], imageUrl: './images/cover-red.jpg' },
  { key: 'v3', name: '夜园灯影', desc: '靛蓝夜色，暖金灯火', palette: ['#1f2a44', '#c8a165', '#ece5d8'], imageUrl: './images/cover-night.jpg' },
]

const stripAfterFirstSection = (html: string) => {
  const parts = html.split(/(?=<h3[\s>])/i)
  return parts.length > 2 ? parts.slice(0, 2).join('') : html
}

const stripIntroBlock = (html: string) =>
  html.replace(/<blockquote[^>]*>[\s\S]*?<\/blockquote>/i, '')

export async function seedDemoWorkForUser(userId: string): Promise<string> {
  const db = getDb()
  const workId = genId('work')

  await db.insert(works).values({
    id: workId,
    userId,
    title: '街巷深处的苏州',
    author: '沈砚秋',
    authorRole: '退休记者 · 从业三十八年',
    template: '新闻作品集',
    theme: '以城市变迁为线索，整理1988—2024年间的新闻报道与人物访谈',
    draft: false,
    shareCode: genShareCode(),
    outlineStep: 1,
    outlineConfirmed: false,
    selectedCoverId: 'v2',
    voicePreset: 'warm-male',
  })

  const chapterIdMap = new Map<string, string>()

  for (let i = 0; i < SEED_CHAPTERS.length; i++) {
    const ch = SEED_CHAPTERS[i]
    const cid = `${workId}_${ch.key}`
    chapterIdMap.set(ch.key, cid)
    await db.insert(chapters).values({
      id: cid,
      workId,
      sortOrder: i,
      no: ch.no,
      title: ch.title,
      intro: ch.intro,
      contentHtml: ch.contentHtml,
      composeMode: 'assist',
      words: countWords(ch.contentHtml),
      illustrationLabel: ch.illustrationLabel,
      illustrationUrl: ch.illustrationUrl,
      illustrationIsAi: false,
      audioStatus: 'pending',
      audioUrl: '',
      audioDuration: '00:00',
    })

    await db.insert(chapterVersions).values([
      {
        id: genId('ver'),
        chapterId: cid,
        workId,
        label: 'v1.3',
        note: '本章润色定稿 · AI 建议已逐条确认',
        contentHtml: ch.contentHtml,
      },
      {
        id: genId('ver'),
        chapterId: cid,
        workId,
        label: 'v1.2',
        note: '整合首篇素材，补齐章节导读',
        contentHtml: stripAfterFirstSection(ch.contentHtml),
      },
      {
        id: genId('ver'),
        chapterId: cid,
        workId,
        label: 'v1.1',
        note: '目录确认后的首个编纂初稿（未加导读）',
        contentHtml: stripIntroBlock(stripAfterFirstSection(ch.contentHtml)),
      },
    ])
  }

  for (const m of SEED_MATERIALS) {
    await db.insert(materials).values({
      id: `${workId}_${m.key}`,
      workId,
      title: m.title,
      date: m.date,
      words: m.words,
      source: m.source,
      filename: `${m.title}.${m.source.toLowerCase()}`,
      content: `【示范稿件原文节选】《${m.title}》（${m.date} · ${m.words}字）。本篇作为示范作品素材已载入，可上传你自己的 .txt / .docx 文件体验真实全文解析与查重。`,
      tagsJson: JSON.stringify(m.tags),
      customTagsJson: '[]',
      recycled: m.recycled,
      duplicated: m.duplicated,
      chapterId: m.chapterKey ? chapterIdMap.get(m.chapterKey) ?? null : null,
      authorized: true,
    })
  }

  for (const c of SEED_COVERS) {
    await db.insert(coverCandidates).values({
      id: genId('cov'),
      workId,
      key: c.key,
      name: c.name,
      desc: c.desc,
      paletteJson: JSON.stringify(c.palette),
      imageUrl: c.imageUrl,
      isAi: false,
    })
  }

  return workId
}

export async function createBlankWorkForUser(
  userId: string,
  input: { title: string; template: string; author?: string; authorRole?: string; theme?: string }
): Promise<string> {
  const db = getDb()
  const workId = genId('work')

  await db.insert(works).values({
    id: workId,
    userId,
    title: input.title.trim() || '未命名作品',
    author: input.author?.trim() || '作者',
    authorRole: input.authorRole?.trim() || '数字出版创作者',
    template: input.template.trim() || '个人回忆录',
    theme: input.theme?.trim() || `围绕《${input.title.trim() || '未命名作品'}》整理个人文稿与出版编纂`,
    draft: true,
    shareCode: genShareCode(),
    outlineStep: 1,
    outlineConfirmed: false,
    selectedCoverId: '',
    voicePreset: 'warm-male',
  })

  const defaultChapters = [
    { key: 'c1', no: '第一章', title: '开篇序幕', intro: '导入素材或使用 AI 目录策划后，可在此定制章节导读与篇目归属。', ill: './images/ill-canal.jpg', label: '章节配图 · 一' },
    { key: 'c2', no: '第二章', title: '人物与旧事', intro: '围绕核心人物与关键事件展开叙述。', ill: './images/ill-pingtan.jpg', label: '章节配图 · 二' },
    { key: 'c3', no: '第三章', title: '时代印记', intro: '记录亲历的时代转折与城市变迁。', ill: './images/ill-city.jpg', label: '章节配图 · 三' },
    { key: 'c4', no: '第四章', title: '日常烟火', intro: '聚焦生活细部、风物与记忆片段。', ill: './images/ill-market.jpg', label: '章节配图 · 四' },
    { key: 'c5', no: '第五章', title: '余韵与回望', intro: '收束全书主旨，沉淀个人感悟。', ill: './images/ill-garden.jpg', label: '章节配图 · 五' },
  ]

  for (let i = 0; i < defaultChapters.length; i++) {
    const ch = defaultChapters[i]
    await db.insert(chapters).values({
      id: `${workId}_${ch.key}`,
      workId,
      sortOrder: i,
      no: ch.no,
      title: ch.title,
      intro: ch.intro,
      contentHtml: '',
      composeMode: 'assist',
      words: 0,
      illustrationLabel: ch.label,
      illustrationUrl: ch.ill,
      illustrationIsAi: false,
      audioStatus: 'pending',
      audioUrl: '',
      audioDuration: '00:00',
    })
  }

  for (const c of SEED_COVERS) {
    await db.insert(coverCandidates).values({
      id: genId('cov'),
      workId,
      key: c.key,
      name: c.name,
      desc: c.desc,
      paletteJson: JSON.stringify(c.palette),
      imageUrl: c.imageUrl,
      isAi: false,
    })
  }

  return workId
}
