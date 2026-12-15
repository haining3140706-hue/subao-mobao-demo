import { chromium } from 'playwright';

const base = 'http://127.0.0.1:8321';
const shots = '../shots';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
const findings = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
const ok = (name, cond, extra = '') => findings.push(`${cond ? 'PASS' : 'FAIL'} | ${name}${extra ? ' | ' + extra : ''}`);
const vis = async (text) => await page.locator(`text=${text}`).first().isVisible().catch(() => false);

// 1. 创建新作品 → 应直接进入工作台
await page.goto(base + '/', { waitUntil: 'networkidle' });
await page.getByText('创建新作品').click();
await page.waitForTimeout(300);
await page.locator('dialog[open] input').first().fill('沧浪笔记');
await page.locator('dialog[open] button:has-text("创建作品")').click();
await page.waitForTimeout(600);
ok('创建后直接进入工作台', await vis('作品形成流程'));
ok('工作台落在素材整理', await vis('上传稿件'));
ok('新建作品不沿用上一部稿件', (await page.locator('main').innerText()).includes('稿件库（0）'));

// 重新加载回到预置作品，继续验证其余链路（刷新即恢复预置数据）
await page.goto(base + '/#/work/compose/c1', { waitUntil: 'networkidle' });
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(500);
const editor = page.locator('[contenteditable]');
await editor.click();
await page.keyboard.press('End');
const before = await editor.innerText();
await page.keyboard.type('/');
await page.waitForTimeout(400);
ok('/ 指令面板打开', (await page.locator('[data-slash-panel]').count()) > 0);
const after = await editor.innerText();
ok('/ 不残留字符', !after.includes('/'), after.includes('/') ? '残留了 /' : '');
// 点击编辑器外部 → 面板关闭
await page.mouse.click(700, 200);
await page.waitForTimeout(300);
ok('点击外部关闭指令面板', (await page.locator('[data-slash-panel]').count()) === 0);

// 3. 作品制作：成果交付清单可见（目录未完成时跳步会先提示，接受提示继续）
await page.locator('aside button:has-text("作品制作")').first().click();
await page.waitForTimeout(400);
const guard = page.locator('button:has-text("仍要前往")');
ok('跳步缺项提示', (await guard.count()) > 0);
if (await guard.count()) { await guard.first().click(); await page.waitForTimeout(500); }
ok('作品制作：成果清单可见', await vis('成果交付清单'));
await page.screenshot({ path: shots + '/r1-produce.png' });

// 4. 阅读端完整链路
await page.locator('header button:has-text("H5 阅读端预览")').click();
await page.waitForTimeout(500);
ok('阅读端封面', await vis('开始阅读'));
await page.getByText('开始阅读').click();
await page.waitForTimeout(400);
ok('阅读端目录', await vis('从第一章开始'));
await page.locator('button:has-text("第一章")').first().click();
await page.waitForTimeout(400);
ok('阅读端正文', await vis('本篇完'));
await page.screenshot({ path: shots + '/r2-reader.png' });
// 音频播放
await page.locator('button[aria-label="播放本章有声"]').click();
await page.waitForTimeout(400);
ok('音频播放切换', await page.locator('button[aria-label="暂停"]').count() > 0);
// 返回目录 → 返回工作台
await page.locator('button:has-text("目录")').first().click();
await page.waitForTimeout(300);
await page.getByText('返回工作台').click();
await page.waitForTimeout(500);
ok('返回工作台', await vis('作品形成流程'));

// 5. 工作台顶栏：返回首页
await page.locator('button[aria-label="返回作品列表"]').click();
await page.waitForTimeout(500);
ok('返回作品列表', await vis('我的作品'));

console.log('\n===== 回归结果 =====');
findings.forEach(f => console.log(f));
console.log('\n===== 控制台错误 =====');
console.log(errors.length ? errors.join('\n') : 'none');
await browser.close();
