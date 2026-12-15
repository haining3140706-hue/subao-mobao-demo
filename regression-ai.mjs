import { chromium } from 'playwright';
const base = 'http://127.0.0.1:8321';
const shots = '../shots';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text().slice(0, 140)); });

await page.goto(base + '/#/work/compose/c1', { waitUntil: 'networkidle' });
await page.waitForTimeout(500);

await page.evaluate(() => {
  const ed = document.querySelector('[contenteditable]');
  const p = ed.querySelectorAll('p')[0];
  const r = document.createRange();
  r.setStart(p.firstChild, 0);
  r.setEnd(p.firstChild, 12);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
});
await page.waitForTimeout(300);
const btn = page.locator('button:has-text("润色")').first();
const box = await btn.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down(); await page.mouse.up();
await page.waitForTimeout(1500);
await page.locator('text=替换选中内容').click();
await page.waitForTimeout(600);
const marks = await page.locator('[contenteditable] .ai-mark').count();
const html = await page.locator('[contenteditable]').innerHTML();
console.log('AI 标识片段数:', marks);
console.log('含润色结果:', html.includes('这条古巷，八百年前就躺在《平江图》上'));
await page.screenshot({ path: shots + '/x4-ai-mark.png' });

// 切章再回来，AI 标识仍在
await page.locator('button:has-text("第二章")').first().click();
await page.waitForTimeout(400);
await page.locator('button:has-text("第一章")').first().click();
await page.waitForTimeout(500);
console.log('切章后 AI 标识仍在:', (await page.locator('[contenteditable] .ai-mark').count()) > 0);

// 审校页：完成后只给「下载批注稿」
await page.goto(base + '/#/work/proofread', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.locator('button:has-text("提交审校")').first().click();
await page.waitForSelector('text=审校完成', { timeout: 20000 });
console.log('审校完成态:', await page.getByText('审校完成').first().isVisible().catch(() => false));
console.log('下载批注稿按钮:', await page.locator('button:has-text("下载批注稿")').isVisible().catch(() => false));
console.log('无逐条处置清单:', (await page.locator('text=勘误清单').count()) === 0);
console.log('errors:', errs.length ? errs : 'none');
await browser.close();
