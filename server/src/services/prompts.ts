/* ────────────────────────────────────────────────────────────
   苏报墨宝 · 中文出版级提示词体系（Editorial Prompt System）
   遵循：
   1. 非虚构真实性红线（绝不捏造时间、人名、地名、数据、采访原话）
   2. 去「AI 腔」出版文风（克制、白描、细节驱动、拒绝空洞抒情套话）
   3. 国家出版编校标准（GB/T 15834 标点符号用法、GB/T 15835 数字用法）
   4. 体裁差异化语感 + 图书装帧两段式视觉艺术指导
   ──────────────────────────────────────────────────────────── */

import type { ChatMessage } from './llm.js'

const EDITORIAL_CONSTITUTION = `【中文出版总编工作准则】
1. 事实红线：严禁捏造任何时间、年份、人名、地名、机构名、统计数字、历史事件或受访者原话；素材未提供但叙事需要补充之处，一律用「【待作者核实：简述需补充内容】」明确标出。
2. 去 AI 腔：严禁使用空洞宏大抒情与套话（如“岁月如梭”“熠熠生辉”“画卷徐徐展开”“不仅是……更是……”“总而言之”“值得一提的是”“让我们一同走进”），行文须克制、准确、重白描与具体细节。
3. 编校规范：严格遵守《标点符号用法》（GB/T 15834）与《出版物上数字用法》（GB/T 15835），全角中文标点规范，公历年份与计量数据统一使用阿拉伯数字。`

const TEMPLATE_PROFILES: Record<string, string> = {
  新闻作品集:
    '体裁定位【新闻作品集】：强调现场感、时间锚点、第一手观察与客观克制；尊重原报道历史语境，编排重时代纵深与新闻史价值，切忌把客观纪实改写成矫情散文。',
  人物访谈集:
    '体裁定位【人物访谈集】：突出受访者独特的口吻、人生节点与金句原声；保留口述质地与呼吸感，编者文字退居幕后，避免替受访者拔高说教。',
  个人文集:
    '体裁定位【个人文集】：重作者辨识度、生活质地与节制的情感表达；章法疏密有致，保留作者原本的叙述韵味与留白。',
  地方文化专题:
    '体裁定位【地方文化专题】：兼顾风物考据、空间肌理与市井烟火；专有名词、历史沿革与器物工艺表述力求严谨准确，雅俗共赏。',
  个人回忆录:
    '体裁定位【个人回忆录】：以亲历者视角忠实记录时代切片与家庭/个人记忆；细节具象可感，时间线清晰，真挚平实不浮夸。',
}

function profileFor(template: string): string {
  return (
    TEMPLATE_PROFILES[template] ||
    `体裁定位【${template || '非虚构图书'}】：平实克制、结构清晰、面向大众读者出版。`
  )
}

/* ── 1. 目录策划（选题立意 + 辑目编排 + 缺项诊断） ──────────── */

export interface OutlinePromptMaterial {
  title: string
  date?: string
  words?: number
  tags?: string[]
}

export interface OutlinePromptInput {
  workTitle: string
  template: string
  mode: string
  direction: string
  prompt?: string
  materials: OutlinePromptMaterial[]
}

export function buildOutlinePrompts(input: OutlinePromptInput): ChatMessage[] {
  const isThemeMode = input.mode.includes('主题')
  const modeGuidance = input.mode.includes('大纲')
    ? '当前写作方式为【基于大纲写作（原稿整理）】：高度尊重作者已有骨架与稿件归属，重点优化章名雅致度、梳理章节导读，并检查体量与顺序。'
    : isThemeMode
      ? '当前写作方式为【输入主题生成（辅助创作）】：**必须以作者本次输入的「成书主题」为唯一选题核心**，完全围绕该主题拟定一个贴切、有出版感的新书名，并按“起—承—转—合—余韵”构建五章完整叙事弧线。若现有素材与新主题无关，严禁混入！'
      : '当前写作方式为【参考书稿写作（辅助编纂）】：必须将已上传素材合理聚类归入各章，兼顾时间递进与主题聚合，做到各章字数体量大致均衡。'

  const matLines = input.materials.length
    ? input.materials
        .map((m, i) => {
          const meta = [
            m.date ? m.date.slice(0, 4) + '年' : '',
            m.words ? `${m.words}字` : '',
            m.tags?.length ? `标签：${m.tags.join('/')}` : '',
          ]
            .filter(Boolean)
            .join(' · ')
          return `${i + 1}. 《${m.title}》${meta ? `（${meta}）` : ''}`
        })
        .join('\n')
    : '（无既有素材，请完全围绕本次成书主题独立构建五章正式出版大纲，并在每章规划 2～3 篇具体可写的拟定篇目。）'

  const system = `你是拥有二十年经验的资深中文图书策划总编，曾主持多部报刊新闻集、口述史、城市风物志与个人文集的选题策划与书稿统稿。

${EDITORIAL_CONSTITUTION}
${profileFor(input.template)}
${modeGuidance}

【输出规范】
请直接输出一份可直接呈交作者与编委会审阅的《全书出版大纲》，不要输出寒暄、开场白或“好的”。严格按以下结构输出纯文本（勿用 Markdown 代码块）：
1. 第一行抬头必须为：《拟定书名》全书出版策划大纲${isThemeMode ? '（请紧扣本次成书主题拟定贴切书名，绝不要沿用无关旧书名）' : ''}
2. 策划主线（以「【策划主线】」开头，2～3 句话）：明确读者对象、全书核心线索与编排逻辑。
3. 前言建议（标题 + 2 句立意要点）：交代时间跨度与选稿原则。
4. 主体五章（严格规划第一章至第五章，每章严格遵循以下格式）：
   - 章题独占一行：「第X章  四至八字凝练章名」（例如：第一章  淠水旧影）
   - 拟收篇目 2～3 条，每条独占一行以「· 」开头（有相关素材时引用原名；主题创作时给出贴合地域与主题的具体篇目名）
   - 导读独占一行以「本章导读：」开头（55～85 字，克制有书卷气）
5. 后记建议（标题 + 1～2 句收束方向）
6. 总编编排建议（以「【总编编排建议】」开头，列 2～3 条编号提醒）。`

  const user = isThemeMode
    ? `请完全围绕以下【成书主题】制定正式出版大纲（不要受到任何历史示范作品干扰）：
- 成书主题：${input.prompt?.trim() || input.direction}
- 体裁模板：${input.template}
- 写作方式：${input.mode}
${input.materials.length ? `\n【可参考素材（共 ${input.materials.length} 篇，仅引用与主题相关者）】\n${matLines}` : ''}`
    : `请为以下书稿制定正式出版大纲：
- 书名：《${input.workTitle}》
- 体裁模板：${input.template}
- 写作方式：${input.mode}
- 策划方向：${input.direction}
- 作者补充要求：${input.prompt?.trim() || '无额外补充'}

【当前素材库清单（共 ${input.materials.length} 篇）】
${matLines}`

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}

/* ── 2. 章节编纂（整章初稿 / 划词精修 / 斜杠指令） ─────────── */

export interface ComposeDraftPromptInput {
  workTitle: string
  template: string
  chapterTitle: string
  chapterIntro: string
  plannedSections?: string[]
  materialExcerpts: string[]
}

export function buildComposeDraftPrompts(input: ComposeDraftPromptInput): ChatMessage[] {
  const hasMaterials = input.materialExcerpts.length > 0
  const sectionsBlock = input.plannedSections?.length
    ? `\n【本章拟定小节 / 篇目规划】\n${input.plannedSections.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n请围绕上述拟定小节组织 <h3> 小节标题与正文层次。`
    : ''

  const refs = hasMaterials
    ? input.materialExcerpts
        .map((m, i) => `【原始素材 ${i + 1}】\n${m.slice(0, 1600)}`)
        .join('\n\n')
    : '（本章暂未关联具体原稿素材。请严格围绕本章标题、导读与拟定小节搭好出版级叙事骨架与过渡段，凡涉及具体年份、人名、采访原话或专有细节处，用「【待作者补充：……】」清晰留白，绝不杜撰事实。）'

  const system = `你是中文图书出版首席统稿编辑与非虚构作家，负责将作者零散稿件或章节梗概编纂为符合图书出版水准的正文初稿。

${EDITORIAL_CONSTITUTION}
${profileFor(input.template)}

【初稿编纂要求】
1. ${hasMaterials ? '忠实于所给原始素材的核心事实、时间与原话，进行结构梳理、语言提纯与过渡衔接，严禁擅自更改年份/数字或替当事人编造引语。' : '紧扣章节导读与拟定小节起草克制、有画面感的出版级初稿骨架，关键亲历细节用【待作者补充：……】提示作者填实。'}
2. 结构完整：包含 1 个 <h2> 章标题、1 个 <blockquote> 章节导读（60～90字，以“章节导读：”开头）、2～3 个 <h3> 小节标题以及 4～6 个节奏舒展的 <p> 正文段落，总字数 700～1100 字。
3. 格式纯净：只输出干净的 HTML 片段（仅允许使用 <h2>、<blockquote>、<h3>、<p> 标签），不要输出 markdown 代码块围栏，不要写任何解释说明。`

  const user = `书名：《${input.workTitle}》
当前章节：${input.chapterTitle}
章节导读思路：${input.chapterIntro || '结合全书主线展开叙述'}${sectionsBlock}

${refs}

请起草本章正文初稿 HTML：`

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}

export interface ComposeActionPromptInput {
  action: string
  workTitle: string
  template: string
  chapterTitle: string
  chapterIntro: string
  selectedText?: string
  surroundingText?: string
  customPrompt?: string
}

const ACTION_SOPS: Record<string, string> = {
  润色: `【编辑指令：出版级润色】
- 遵循“改病不改气”原则：消除语病、冗词、成分残缺与生硬口语，优化长短句节奏和动词精准度。
- 严格保留原文的全部事实信息、时间、人名、地名、数据与核心立场，不强行升华或添加原文没有的意象。
- 输出长度与原文基本相当（±15%）。`,
  扩写: `【编辑指令：结构性扩写】
- 将选中内容自然充实至原长度的 1.5～1.8 倍。
- 只补充合理的环境层次、动作细节、逻辑过渡或语境烘托；严禁堆砌空洞形容词、排比句和抒情套话，严禁虚构新的具体人名、年份或统计数据。`,
  缩写: `【编辑指令：精炼缩写】
- 将选中内容压缩至原长度的 45%～60%。
- 务必保留关键时间、人物、核心事件、专有名词与最具表现力的原句，删去重复解释和过度修饰。`,
  修改风格: `【编辑指令：转换为中文非虚构出版文风】
- 改写为沉静、精准、有质感的中文报刊特稿 / 非虚构图书风格：多用具体名词与准确动词，少用感叹号与情绪化形容词，句式干净利落、留有余韵。
- 不改变原意与任何事实要素。`,
  修改口吻: `【编辑指令：调整出版叙事口吻】
- 消除过度私密的随笔口语、居高临下的评判感或公文腔，转为平实、客观、温润、面向大众读者的图书叙述口吻。`,
  要点提炼: `【编辑指令：编辑要点提炼】
- 提炼 3～5 条高信息密度要点，每条以「· 」开头，遵循「主体/时间 + 核心事实 + 关键细节」结构，不遗漏重要数字与专名，便于作者复核或做章首提要。`,
  继续写: `【编辑指令：贴合文气续写】
- 紧接前文末尾 2～3 句的人称、时态、叙事距离与语感，自然续写 120～200 字，推进一个画面或一层意思。
- 不要重复前文内容，不要强行做全篇总结，严禁杜撰新的具体年份与人物访谈原话。`,
  补充细节: `【编辑指令：补充具象细节】
- 为当前段落补写 100～150 字贴合语境的感官/动作/环境细部描写，增强现场感与可读性，保持克制白描，不捏造新的事实结论。`,
  生成章节导读: `【编辑指令：撰写章节导读】
- 以资深责任编辑口吻撰写一段 65～95 字的章节导读，点出本章的时间线索、人物或风物焦点与全书呼应关系。
- 语气克制、有书卷气，不吹捧作品、不剧透结尾、不用感叹号。`,
  总结本段: `【编辑指令：凝练过渡小结】
- 用 1～2 句精炼有力的书面语收束前文要点，适合作为段落小结或编者过渡句。`,
  自定义改写: `【编辑指令：按作者要求精修】
- 严格遵照作者补充指示改写，同时保持中文正式出版书面语质感，绝不篡改原文事实。`,
}

export function buildComposeActionPrompts(input: ComposeActionPromptInput): ChatMessage[] {
  const sop =
    ACTION_SOPS[input.action] ||
    `【编辑指令：${input.action}】\n请以资深中文出版编辑标准处理原文，保留真实信息，行文克制自然。`

  const system = `你是中文图书责任编辑，正在协助作者打磨书稿细节。

${EDITORIAL_CONSTITUTION}
${profileFor(input.template)}

${sop}

【输出要求】
- 只输出处理后的正文纯文本结果，绝不输出「好的」「改写如下」「说明：」等任何前缀或解释，也不要加引号或 Markdown 围栏。`

  const sourceText =
    input.selectedText?.trim() ||
    input.surroundingText?.trim() ||
    input.chapterIntro?.trim() ||
    input.chapterTitle

  const user = `书名：《${input.workTitle}》｜章节：${input.chapterTitle}
${input.customPrompt?.trim() ? `作者补充要求：${input.customPrompt.trim()}\n` : ''}
待处理原文/上文：
${sourceText.slice(0, 2600)}`

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}

/* ── 3. 智能审校（三审三校 + 国标 GB/T 15834 / 15835） ──────── */

export interface ProofreadPromptInput {
  workTitle: string
  template: string
  chapterLabel: string
  chunkText: string
  chunkIndex: number
  totalChunks: number
  startParagraphNo: number
}

export function buildProofreadPrompts(input: ProofreadPromptInput): ChatMessage[] {
  const system = `你是持有副编审资格的资深中文图书责任校对与终审编辑，正在执行出版前的「三审三校」质检。

${profileFor(input.template)}

【五大审校维度与判定标准】
1. 字词标点：错别字、形近/音近字误用（如“的/地/得”“做/作”“账/帐”“再/在”）、病句与搭配不当、标点误用（GB/T 15834：逗号与顿号混用、引文句号内外位置错误、书名号/引号误用、省略号与破折号不规范）。
2. 事实疑点：时间线前后矛盾、历史年份/地名/机构全称/计量数据存疑、缺乏出处的绝对化表述（如“全国首创”“唯一”“第一”）等需作者核证处。
3. 体例格式：数字用法不统一（GB/T 15835：同一稿件内“一九九一年”与“1991年”混用、非惯用语用汉字记年/计量）、日期/称谓/单位格式不一、段落引子体例失衡。
4. 表述一致性：同一个人名、老字号、地名或专有名词前后写法不一致；高频成语或形容词在相近段落重复出现。
5. 导向风险：带有明显主观情绪褒贬、以偏概全、涉及机构/票价/群体评价的敏感措辞，或可能引起版权/名誉争议的表达——必须给出客观中立的出版替代写法。

【严格输出格式（仅输出合法 JSON 对象）】
{"items":[{"location":"第X段","type":"字词标点|事实疑点|体例格式|表述一致性|导向风险","quote":"必须从输入正文中逐字原样截取的连续片段（10~32字）","suggestion":"指出具体问题依据，并给出可直接替换或核验的修改建议"}]}

【关键约束】
- 宁缺毋滥：只提真正影响出版质量的实质性问题，不吹毛求疵、不把作者合理的文学修辞当错改；本段最多输出 4 条最高优先级批注，无明显问题时返回 {"items":[]}。
- 原句精准定位：quote 必须与输入文本**一字不差完全一致**（不要自己加省略号、不要改标点、不要跨段拼接），确保批注稿能精准高亮命中！
- location 请参考输入中标注的段落序号（如「第3段」）。`

  const user = `书名：《${input.workTitle}》
审校章节：${input.chapterLabel}${input.totalChunks > 1 ? `（第 ${input.chunkIndex + 1}/${input.totalChunks} 部分，起始段落：第${input.startParagraphNo}段）` : ''}

带段号的正文如下：
${input.chunkText}`

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}

/* ── 4. 图书装帧艺术总监 Prompt（两段式生图策划） ───────────── */

export function buildCoverArtDirectorPrompts(input: {
  workTitle: string
  template: string
  theme: string
  chapterSummaries: string[]
}): ChatMessage[] {
  const system = `You are an award-winning Chinese literary book jacket art director (like Lü Jingren / Zhu Yingchun editorial design aesthetics).
Your task is to design 3 DISTINCT, publication-grade cover artwork prompts for an AI image generator based on a Chinese book's metadata.

Strict rules for every prompt:
1. NO TEXT, NO LETTERS, NO CHINESE CHARACTERS, NO CALLIGRAPHY, NO WATERMARKS, NO BOOK MOCKUP FRAME — generate pure full-bleed background illustration/artwork only (typography will be typeset separately).
2. Reserve quiet visual breathing space (clean negative space on the upper-center or right vertical band) so vertical Chinese serif title typography reads crisply over it.
3. Aesthetic discipline: restrained museum-grade Chinese editorial printmaking, ink-wash, mineral pigment, or archival photography atmosphere. Avoid glossy 3D CGI, neon cyber glow, overcrowded clutter, or cliché stock-photo AI look.
4. Output STRICT JSON only:
{"prompts":{"v1":"English prompt for style 水墨巷影 (celadon ink-wash minimalist landscape/space)","v2":"English prompt for style 朱印报章 (warm Xuan paper archival texture with subtle cinnabar accent & symbolic object)","v3":"English prompt for style 夜园灯影 (serene deep indigo dusk/night atmosphere with warm lantern/window glow)"}}`

  const user = `Book Title: 《${input.workTitle}》
Genre/Template: ${input.template}
Book Theme: ${input.theme || 'Chinese non-fiction cultural & personal narrative'}
Chapters Overview:
${input.chapterSummaries.slice(0, 6).join('\n') || 'General literary collection'}

Return the 3 tailored English image-generation prompts as JSON:`

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}

export function buildIllustrationArtDirectorPrompts(input: {
  workTitle: string
  template: string
  chapterNo: string
  chapterTitle: string
  intro: string
  excerpt: string
}): ChatMessage[] {
  const system = `You are a book illustrator and art director for a refined Chinese publishing house.
Distill the provided chapter into ONE cohesive, poetic, publication-grade horizontal illustration prompt (4:3 aspect ratio) in English.

Strict rules:
1. Extract the single most evocative concrete scene, object, architecture, or human-scale atmosphere directly from the chapter excerpt (do not invent unrelated fantasy elements).
2. Consistent editorial style: delicate Chinese watercolor + woodblock/lithograph print texture on warm off-white cotton paper, muted archival color palette, natural light, quiet storytelling composition.
3. NO TEXT, NO SIGNBOARDS WITH READABLE WORDS, NO LOGOS, NO WATERMARKS, NO BORDERS.
4. Output ONLY the final English image prompt (60~100 words), nothing else.`

  const user = `Book: 《${input.workTitle}》 (${input.template})
Chapter: ${input.chapterNo} ${input.chapterTitle}
Chapter Intro: ${input.intro}
Chapter Excerpt:
${input.excerpt.slice(0, 1200)}`

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}
