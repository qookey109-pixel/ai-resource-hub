const { test, expect } = require('@playwright/test');

test('card hit target opens detail and Escape closes through history', async ({ page }) => {
  await page.goto('/');

  const defaultTitle = await page.title();
  const card = page.locator('.card').first();
  const resourceName = await card.locator('.name').textContent();
  const hitTarget = card.locator('.card-detail-hit');
  await expect(hitTarget).toBeVisible();
  await expect(hitTarget).toHaveAttribute('aria-haspopup', 'dialog');
  await expect(hitTarget).toHaveAttribute('aria-controls', 'resource-detail-dialog');

  await hitTarget.click();

  const dialog = page.locator('#resource-detail-dialog');
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/resource=/);
  await expect(page).toHaveTitle(`${resourceName} — Qookey AI Resource Hub`);
  await expect(hitTarget).toHaveAttribute('aria-expanded', 'true');

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page).not.toHaveURL(/resource=/);
  await expect(page).toHaveTitle(defaultTitle);
  await expect(hitTarget).toHaveAttribute('aria-expanded', 'false');
});

test('opening a detail card increments the shared click counter once', async ({ page }) => {
  let detailPosts = 0;

  await page.route('**/api/resource-clicks', async (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, counts: {} })
      });
      return;
    }

    if (request.method() === 'POST') {
      detailPosts += 1;
      const body = request.postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, resource_id: body.resource_id, count: detailPosts })
      });
      return;
    }

    await route.continue();
  });

  await page.goto('/');
  await expect(page.locator('.resource-click-count').first()).toBeVisible();

  await page.locator('.card-detail-hit').first().click();
  await expect(page.locator('#resource-detail-dialog')).toBeVisible();
  await expect.poll(() => detailPosts).toBe(1);
});

test('external open and favorite controls do not open the detail dialog', async ({ page }) => {
  await page.goto('/');

  const card = page.locator('.card').first();
  const dialog = page.locator('#resource-detail-dialog');
  const visit = card.locator('.visit');

  await visit.evaluate((element) => {
    element.addEventListener('click', (event) => event.preventDefault(), { once: true });
  });
  await visit.click();
  await expect(dialog).toBeHidden();

  const favorite = card.locator('.favorite-button');
  await expect(favorite).toBeVisible();
  await favorite.click();
  await expect(dialog).toBeHidden();
});

test('direct Archify detail URL opens and browser back closes it', async ({ page }) => {
  await page.goto('/?resource=tt-a1i-archify');

  const dialog = page.locator('#resource-detail-dialog');
  await expect(dialog).toBeVisible();
  await expect(page).toHaveTitle('Archify — Qookey AI Resource Hub');
  await expect(page.locator('#resource-detail-title')).toContainText('Archify');
  await expect(page.locator('.resource-detail-links')).toContainText('Project Page');

  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(page).not.toHaveURL(/resource=/);
});

test('share action exposes a resource-specific URL', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');

  await page.locator('.card-detail-hit').first().click();
  const currentUrl = page.url();
  expect(currentUrl).toContain('resource=');

  const share = page.locator('.resource-detail-share');
  await share.click();
  await expect(share).toContainText('已複製');

  const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboardText).toBe(currentUrl);
});


test('deprecated status is localized in resource detail', async ({ page }) => {
  const catalog = require('../data/resources.json');
  const fixture = JSON.parse(JSON.stringify(catalog));
  const resource = fixture.resources[0];
  resource.status = 'deprecated';

  await page.route('**/data/resources.json', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(fixture)
    });
  });

  await page.goto('/?resource=' + encodeURIComponent(resource.id));
  await expect(page.locator('#resource-detail-dialog')).toBeVisible();
  await expect(page.locator('.resource-detail-facts')).toContainText('已棄用');
});


test('detail dialog exposes its summary and keeps global search shortcut inactive', async ({ page }) => {
  await page.goto('/');

  await page.locator('.card-detail-hit').first().click();

  const dialog = page.locator('#resource-detail-dialog');
  const close = page.locator('.resource-detail-close');
  await expect(dialog).toHaveAttribute('aria-describedby', 'resource-detail-summary');
  await expect(page.locator('#resource-detail-summary')).not.toBeEmpty();
  await expect(close).toBeFocused();

  await page.keyboard.press('/');
  await expect(close).toBeFocused();
  await expect(page.locator('#search')).not.toBeFocused();
  await expect(dialog).toBeVisible();
});


test('video toolkit detail shows the copyable prompt and upstream links', async ({ page }) => {
  await page.goto('/?resource=romanticamaj-awesome-video-toolkit');
  const dialog = page.locator('#resource-detail-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.resource-detail-title')).toContainText('Awesome Video Toolkit');
  await expect(dialog.locator('.resource-detail-notes')).toContainText("請用我提供的遊戲實拍素材剪成 25 秒預告。保留接近路口、轉彎、駛離三段，依序呈現。不要用 AI 生成畫面代替實拍；缺少哪段就標出，不要補造。輸出前確認手機上能看清楚轉角和字幕。");
  await expect(dialog.getByRole('link', { name: '繁體中文工具清單' })).toHaveAttribute('href', 'https://github.com/romanticamaj/awesome-video-toolkit/blob/main/README.zh-TW.md');
  await expect(dialog.getByRole('link', { name: '工具索引 JSON' })).toHaveAttribute('href', 'https://github.com/romanticamaj/awesome-video-toolkit/blob/main/data/tools.json');
  await page.reload();
  await expect(dialog.locator('.resource-detail-notes')).toContainText('不要用 AI 生成畫面代替實拍');
});

for (const [id, title, link, expectedUrl, note] of [
  ['jiro-build', 'Jiro', 'Jiro Builder 官方說明', 'https://jiro.build/builder', '原始碼匯出需付費'],
  ['navbar-gallery', 'Navbar Gallery', '手機導覽案例', 'https://www.navbar.gallery/mobile-navigation', '不代表原網站素材可轉用'],
  ['footer-design-gallery', 'Footer.design', '動態頁尾案例', 'https://www.footer.design/styles/animated', '不代表原網站素材可轉用'],
  ['cta-gallery', 'CTA Gallery', '表單 CTA 案例', 'https://www.cta.gallery/categories/form', '不代表原網站素材可轉用'],
]) {
  test(`design resource ${id} is discoverable and keeps usage limits on reload`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.locator('#search').fill(title);
    const card = page.locator('.card').filter({ hasText: title });
    await expect(card).toHaveCount(1);
    await card.locator('.card-detail-hit').click();
    const dialog = page.locator('#resource-detail-dialog');
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(new RegExp('resource=' + id));
    await expect(dialog.getByRole('link', { name: link })).toHaveAttribute('href', expectedUrl);
    await expect(dialog.locator('.resource-detail-notes')).toContainText(note);
    await page.reload();
    await expect(dialog.locator('.resource-detail-title')).toContainText(title);
    await expect(dialog.locator('.resource-detail-notes')).toContainText(note);
  });
}
