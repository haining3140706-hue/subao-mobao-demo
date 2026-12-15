import { chromium } from 'playwright';

const base = 'http://127.0.0.1:8321';
const shots = '../shots';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text().slice(0, 140)); });

const ok = (name, cond, extra = '') => console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${extra ? ' | ' + extra : ''}`);
const vis = async (t) => page.locator(`text=${t}`).first().isVisible().catch(() => false);

await page.goto(base + '/', { waitUntil: 'networkidle' });
ok('首页：收录稿件 16 篇', await vis('16'), '');
const homeText = await page.locator('main').innerText();
ok('首页：累计字数 4.5 万字', homeText.includes('4.5') && homeText.includes('累计字数'), '');
ok('首页：有声 178 分钟', homeText.includes('178'), '');

await page.locator('.group.cursor-pointer').first().click();
await page.waitForTimeout(500);

// 0. 目录策划：默认停在「输入要求」，并走完生成 → 确认（让后续步骤可进入）
ok('目录：默认停在输入要求步', await vis('下一步：生成作品大纲'));
await page.locator('button:has-text("下一步：生成作品大纲")').click();
await page.waitForTimeout(1200);
await page.locator('button:has-text("完成，确认目录与篇目归属")').click({ timeout: 20000 });
await page.waitForTimeout(500);
await page.locator('button:has-text("确认目录并进入编纂")').first().click();
await page.waitForTimeout(500);

// 1. 审校页：完成后只提供「下载批注稿」，不再有逐条处置清单
await page.locator('aside button:has-text("智能审校")').first().click();
await page.waitForTimeout(600);
ok('审校：未提交时提示尚未审校', await vis('当前书稿尚未提交审校'));
await page.locator('button:has-text("提交审校")').click();
await page.waitForSelector('text=审校完成', { timeout: 20000 });
ok('审校：完成后进入完成态', await vis('审校完成'));
ok('审校：无逐条处置清单', (await page.locator('text=勘误清单').count()) === 0);
ok('审校：下载批注稿按钮可用', await page.locator('button:has-text("下载批注稿")').isEnabled());
await page.screenshot({ path: shots + '/x1-proofread.png' });

// 2. 下载批注稿：拿到的是一份可打开的 HTML 稿件，含正文与批注
const dl = page.waitForEvent('download');
await page.locator('button:has-text("下载批注稿")').click();
const file = await dl;
ok('下载：文件名带作品名', file.suggestedFilename().includes('审校批注稿'), file.suggestedFilename());
const tmp = await file.path();
const fs = await import('node:fs');
const doc = fs.readFileSync(tmp, 'utf8');
ok('批注稿：含书稿正文', doc.includes('平江路记事') && doc.includes('巷陌光阴'));
ok('批注稿：含批注原文与建议', doc.includes('蟹壳黄') && doc.includes('批注：'));
ok('批注稿：批注号与章节挂接', doc.includes('本章批注') && doc.includes('第一章'));

// 3. 重新提交审校 → 进度 → 完成（本轮批注重新生成）
await page.locator('button:has-text("重新提交审校")').click();
await page.waitForTimeout(500);
ok('重新审校：进入进行中', await vis('正在审校中'));
await page.waitForTimeout(7000);
ok('重新审校：完成', await vis('审校完成'));
ok('重新审校：批注分布仍在', await vis('批注分布'));

// 4. 切步骤后再回来：状态保持
await page.locator('aside button:has-text("作品制作")').first().click();
await page.waitForTimeout(500);
await page.locator('aside button:has-text("智能审校")').first().click();
await page.waitForTimeout(500);
ok('切步骤回来：审校完成态保留', await vis('审校完成'));

// 7. 编纂切章不丢稿
await page.locator('aside button:has-text("章节编纂")').first().click();
await page.waitForTimeout(600);
const ed = page.locator('[contenteditable]');
await ed.click();
await page.keyboard.press('End');
await page.keyboard.type('【切章测试】');
await page.waitForTimeout(300);
await page.locator('button:has-text("第二章")').first().click();
await page.waitForTimeout(400);
await page.locator('button:has-text("第一章")').first().click();
await page.waitForTimeout(500);
const txt = await ed.innerText();
ok('切章回来：编辑内容保留', txt.includes('【切章测试】'));
await page.screenshot({ path: shots + '/x3-compose.png' });

// 8. 去阅读端再回来，编辑内容仍在 + 封面选择保留
await page.locator('aside button:has-text("作品制作")').first().click();
await page.waitForTimeout(500);
await page.locator('text=水墨巷影').first().click();
await page.waitForTimeout(300);
await page.locator('header button:has-text("H5 阅读端预览")').click();
await page.waitForTimeout(600);
await page.getByText('开始阅读').click();
await page.waitForTimeout(400);
await page.getByText('返回工作台').click();
await page.waitForTimeout(600);
const coverText = await page.locator('main').innerText();
ok('阅读端往返：封面选择保留', coverText.includes('已选定「水墨巷影」'));

// 9. 素材回收站跨步骤保留
await page.locator('aside button:has-text("素材整理")').first().click();
await page.waitForTimeout(500);
const row = page.locator('div.group', { hasText: '观前街的清晨' }).first();
await row.hover();
await row.locator('button[title="移入回收站"]').click();
await page.waitForTimeout(400);
await page.locator('aside button:has-text("目录策划")').first().click();
await page.waitForTimeout(400);
await page.locator('aside button:has-text("素材整理")').first().click();
await page.waitForTimeout(400);
ok('跨步骤：回收站状态保留', !(await vis('观前街的清晨：老字号的第一炉蟹壳黄')));

console.log('errors:', errs.length ? errs : 'none');
await browser.close();
