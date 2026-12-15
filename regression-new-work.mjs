import { chromium } from 'playwright';

/* 新建作品全链路：验证完成条件、主按钮门禁、审校批注稿与打包交付 */
const base = 'http://127.0.0.1:8321';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text().slice(0, 140)); });

let pass = 0, fail = 0;
const ok = (n, c, e = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'} | ${n}${e ? ' | ' + e : ''}`); };
const vis = async (t) => page.locator(`text=${t}`).first().isVisible().catch(() => false);
const hash = () => page.evaluate(() => location.hash.replace(/^#/, ''));
const bar = () => page.locator('div.sticky.bottom-0 button').last();
const body = () => page.locator('main').innerText();

await page.goto(base + '/', { waitUntil: 'networkidle' });
await page.locator('button:has-text("创建新作品")').click();
await page.waitForTimeout(300);
await page.locator('dialog[open] input').first().fill('沧浪笔记');
await page.locator('dialog[open] button:has-text("创建作品")').click();
await page.waitForTimeout(600);

/* 1. 素材整理：空库 + 主按钮禁用 → 上传后启用 */
ok('素材：空稿件库', (await body()).includes('稿件库（0）'));
ok('素材：主按钮禁用', await bar().isDisabled());
await page.locator('button:has-text("上传稿件")').first().click();
await page.waitForTimeout(300);
await page.locator('dialog[open] input[type=file]').setInputFiles({
  name: '沧浪笔记·试写稿.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('demo'),
});
await page.waitForTimeout(2400);
ok('素材：上传后出现待归类条目', (await body()).includes('已提取 · 待归类'));
ok('素材：主按钮已启用', await bar().isEnabled());
await bar().click();
await page.waitForTimeout(500);
ok('素材 → 目录策划', (await hash()) === '/work/outline', await hash());

/* 2. 目录策划：先生成大纲，主按钮才可用 */
ok('目录：未生成大纲时主按钮禁用', await bar().isDisabled());
await page.locator('button:has-text("下一步：生成作品大纲")').click();
await page.waitForTimeout(1200);
ok('目录：大纲弹窗出现', await vis('作品大纲'));
await page.locator('button:has-text("完成，确认目录与篇目归属")').click({ timeout: 20000 });
await page.waitForTimeout(600);
ok('目录：生成大纲后仍需确认，主按钮未启用', await bar().isDisabled());
await page.locator('button:has-text("确认目录并进入编纂")').first().click();
await page.waitForTimeout(600);
ok('目录 → 编纂', (await hash()).startsWith('/work/compose'), await hash());

/* 3. 五章正文写满，主按钮才可用 */
ok('编纂：空正文时主按钮禁用', await bar().isDisabled());
for (const c of ['c1', 'c2', 'c3', 'c4', 'c5']) {
  await page.goto(base + `/#/work/compose/${c}`);
  await page.waitForTimeout(350);
  await page.locator('[contenteditable]').click();
  await page.keyboard.type('这是一段用于演示的章节正文，字数需要超过四十个字才能满足完成条件，因此再补一句。'.repeat(2));
  await page.waitForTimeout(250);
}
ok('编纂：五章写满后主按钮启用', await bar().isEnabled());
await bar().click();
await page.waitForTimeout(500);
ok('编纂 → 智能审校', (await hash()) === '/work/proofread', await hash());

/* 4. 审校：先跑一轮，再逐条处置，才能提交 */
ok('审校：初始未提交', await vis('当前书稿尚未提交审校'));
ok('审校：主按钮禁用（未审校）', await bar().isDisabled());
await page.locator('button:has-text("提交审校")').first().click();
await page.waitForTimeout(7200);
ok('审校：本轮完成', await vis('审校完成'));
ok('审校：完成后主按钮启用', await bar().isEnabled());
ok('审校：可直接下载批注稿', await page.locator('button:has-text("下载批注稿")').isVisible());

/* 5. 审校完成 → 进入作品制作 */
await bar().click();
await page.waitForTimeout(600);
ok('审校 → 作品制作', (await hash()) === '/work/produce', await hash());

/* 6. 补齐封面与章节有声 → 主按钮可打包 */
ok('制作：封面未选时主按钮禁用', await bar().isDisabled());
await page.locator('button:has-text("水墨巷影")').first().click();
await page.waitForTimeout(300);
for (let i = 0; i < 5; i++) {
  const row = page.locator('div.divide-y > div').nth(i);
  await row.locator('button[title="重新生成"]').click();
  await page.waitForTimeout(500);
}
await page.waitForTimeout(2200);
ok('制作：封面 + 音频齐备后主按钮启用', await bar().isEnabled());
ok('成果清单：显示可交付', await vis('可交付'));

/* 7. 打包下载全部成果 */
const dl = page.waitForEvent('download');
await bar().click();
const packed = await dl;
ok('打包：下载成果清单', packed.suggestedFilename().includes('成果交付清单'), packed.suggestedFilename());

await page.screenshot({ path: '../shots/x3-new-work-done.png' });
console.log(`\n合计 ${pass} 通过 / ${fail} 失败`);
console.log('errors:', errs.length ? errs : 'none');
await browser.close();
