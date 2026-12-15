import { chromium } from 'playwright';

const base = 'http://127.0.0.1:8321';
const shots = '../shots';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text().slice(0, 140)); });

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${extra !== '' ? ' | ' + extra : ''}`); };
const vis = async (t) => page.locator(`text=${t}`).first().isVisible().catch(() => false);
const hash = () => page.evaluate(() => location.hash.replace(/^#/, ''));
const mainText = () => page.locator('main').innerText();

/* 1. 首页 → 卡片直达「第一个未完成步骤」= 目录策划 */
await page.goto(base + '/', { waitUntil: 'networkidle' });
ok('首页：提示下一步是哪一步', (await mainText()).includes('下一步是'));
await page.locator('.group.cursor-pointer').first().click();
await page.waitForTimeout(500);
ok('卡片直达第一个未完成步骤', (await hash()) === '/work/outline', await hash());

/* 2. 目录策划：默认停在「输入要求」，可完整走生成 → 确认 */
ok('目录：默认停在输入要求步', await vis('下一步：生成作品大纲'));
const sideText = await page.locator('aside').first().innerText();
ok('状态不越级：目录未完成时后续步骤不显示已完成', (sideText.match(/已完成/g) || []).length === 1, sideText.replace(/\n/g, ' | '));
await page.locator('button:has-text("下一步：生成作品大纲")').click();
await page.waitForTimeout(1200);
await page.locator('button:has-text("完成，确认目录与篇目归属")').click({ timeout: 20000 });
await page.waitForTimeout(500);
await page.locator('button:has-text("确认目录并进入编纂")').first().click();
await page.waitForTimeout(500);
ok('目录策划走完进入编纂', (await hash()) === '/work/compose/c1', await hash());

/* 3. 窄屏导航（原先 aside 在 <1024px 整个消失） */
await page.setViewportSize({ width: 900, height: 800 });
await page.waitForTimeout(300);
ok('窄屏：出现横向步骤条', await page.locator('nav[aria-label="作品形成流程（窄屏）"]').isVisible());
ok('窄屏：桌面侧栏已隐藏', !(await page.locator('aside').first().isVisible()));
await page.locator('nav[aria-label="作品形成流程（窄屏）"] button:has-text("目录策划")').click();
await page.waitForTimeout(400);
ok('窄屏：点步骤条可换步', (await hash()) === '/work/outline', await hash());
await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForTimeout(200);

/* 4. 编纂：章节落在 URL 上，刷新不丢 */
await page.locator('aside button:has-text("章节编纂")').first().click();
await page.waitForTimeout(400);
ok('编纂：URL 带章节', (await hash()) === '/work/compose/c1', await hash());
await page.locator('button:has-text("第二章")').first().click();
await page.waitForTimeout(400);
ok('切章：URL 同步为 c2', (await hash()) === '/work/compose/c2', await hash());
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(300);
ok('刷新后仍在第二章', (await hash()) === '/work/compose/c2', await hash());
ok('刷新后正文是第二章', (await page.locator('[contenteditable]').innerText()).includes('手上有活') || (await page.locator('[contenteditable]').innerText()).includes('评弹'));

/* 5. 目录策划：刷新后重走生成，确认目录沿用上次章节 c2 */
await page.locator('aside button:has-text("目录策划")').first().click();
await page.waitForTimeout(400);
await page.locator('button:has-text("下一步：生成作品大纲")').click();
await page.waitForTimeout(1200);
await page.locator('button:has-text("完成，确认目录与篇目归属")').click({ timeout: 20000 });
await page.waitForTimeout(500);
await page.locator('button:has-text("确认目录并进入编纂")').first().click();
await page.waitForTimeout(400);
ok('确认目录沿用上次章节', (await hash()) === '/work/compose/c2', await hash());

/* 6. 阅读端：点哪一章读哪一章 */
await page.goto(base + '/#/reader', { waitUntil: 'networkidle' });
await page.locator('button:has-text("开始阅读")').click();
await page.waitForTimeout(300);
await page.locator('button:has-text("第三章")').first().click();
await page.waitForTimeout(400);
ok('阅读端：第三章写入 URL', (await hash()) === '/reader/c3', await hash());
const readText = await mainText();
ok('阅读端：标题为第三章', readText.includes('新城生长'));
ok('阅读端：正文是第三章首篇', readText.includes('园区奠基那一天'));
ok('阅读端：篇目计数按实际计算', readText.includes('1/3'), readText.includes('1/3') ? '' : readText.slice(0, 60));
await page.locator('button:has-text("下一篇")').click();
await page.waitForTimeout(300);
ok('阅读端：下一篇为同章第二篇', (await mainText()).includes('金鸡湖畔'));
await page.locator('button:has-text("目录")').first().click();
await page.waitForTimeout(400);
ok('阅读端：回目录清空章节', (await hash()) === '/reader', await hash());

/* 7. 浏览器后退 */
await page.goBack();
await page.waitForTimeout(400);
ok('浏览器后退回到上一阅读位置', (await hash()).startsWith('/reader/c3'), await hash());

/* 8. 作品制作：先完成审校，音频生成后主按钮可打包下载 */
await page.goto(base + '/#/work/proofread', { waitUntil: 'networkidle' });
await page.locator('button:has-text("提交审校")').click();
await page.waitForSelector('text=审校完成', { timeout: 20000 });
ok('审校：完成后可下载批注稿', await page.locator('button:has-text("下载批注稿")').isVisible());
await page.goto(base + '/#/work/produce', { waitUntil: 'networkidle' });
const cta = page.locator('button:has-text("打包下载全部成果")').first();
ok('制作：音频未齐时主按钮禁用', await cta.isDisabled());
await page.locator('button:has-text("生成全部音频")').click();
await page.waitForTimeout(2400);
ok('制作：音频齐备后主按钮可用', await cta.isEnabled());
ok('成果清单：PDF 待确认版本', (await mainText()).includes('待确认版本'));
const dl = page.waitForEvent('download');
await cta.click();
const packed = await dl;
ok('打包：下载成果清单', packed.suggestedFilename().includes('成果交付清单'), packed.suggestedFilename());

/* 9. 弹窗：Esc 可关、role=dialog */
await page.locator('button[aria-label="返回作品列表"]').click();
await page.waitForTimeout(400);
await page.locator('button:has-text("创建新作品")').click();
await page.waitForTimeout(300);
ok('弹窗存在 role=dialog', (await page.locator('dialog[open]').count()) > 0);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
ok('弹窗 Esc 关闭', (await page.locator('dialog[open]').count()) === 0);

/* 10. 新建作品：回到第一步、素材归零、跳步有提示 */
await page.locator('button:has-text("创建新作品")').click();
await page.locator('input[placeholder*="沧浪笔记"]').fill('沧浪笔记');
await page.locator('button:has-text("创建作品")').click();
await page.waitForTimeout(500);
ok('新建作品：进入素材整理', (await hash()) === '/work/materials', await hash());
ok('新建作品：顶栏换成新名字', (await page.locator('header').innerText()).includes('沧浪笔记'));
ok('新建作品：不沿用上一部稿件', (await mainText()).includes('稿件库（0）'));
ok('新建作品：五步全部未完成', (await page.locator('aside').innerText()).includes('0/5'));

await page.locator('aside button:has-text("作品制作")').first().click();
await page.waitForTimeout(400);
ok('跳步：给出缺项提示而非直接放行', await vis('这一步的前置还没完成'));
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
ok('跳步：Esc 后留在本步', (await hash()) === '/work/materials', await hash());

await page.screenshot({ path: shots + '/x2-flow-end.png' });
console.log(`\n合计 ${pass} 通过 / ${fail} 失败`);
console.log('errors:', errs.length ? errs : 'none');
await browser.close();
