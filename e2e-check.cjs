const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 430, height: 860 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' });
  await page.getByText('Find dinner together').click();
  await page.getByText('Create invite link').click();
  await page.getByText('Continue', { exact: true }).click();
  await page.getByText('Start swiping').click();
  await page.locator('#recipe-card').waitFor({ state: 'visible' });

  for (let attempt = 0; attempt < 14; attempt += 1) {
    if (await page.locator('#match').isVisible()) {
      if (await page.locator('#final-match-list').isVisible()) break;
      await page.getByRole('button', { name: /Keep swiping/i }).click();
    }
    if (await page.locator('#results').isVisible()) break;
    await page.locator('#like').click();
    await page.waitForTimeout(260);
  }

  if (await page.locator('#final-match-list').isVisible()) {
    const cards = page.locator('#final-match-list button');
    if (await cards.count() !== 3) throw new Error('Expected exactly three final match cards');
    await cards.first().click();
    await page.locator('#details-screen').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: /Choose for tonight/i }).click();
    if (!await page.evaluate(() => JSON.parse(localStorage.getItem('nomnom-saved-recipes') || '[]').length)) throw new Error('Expected chosen recipe to persist');
    await page.locator('#details-back').click();
    await page.locator('#match').waitFor({ state: 'visible' });
    await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Saved dinners' }).click();
    if (await page.locator('#saved-list button').count() < 1) throw new Error('Expected saved recipe after restart');
    const savedCard = page.locator('#saved-list .saved-recipe').first(); const box = await savedCard.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + 5, box.y + box.height / 2); await page.mouse.up();
    await page.waitForTimeout(350); await page.getByRole('button', { name: 'Delete' }).click();
    if (await page.locator('#saved-list .saved-recipe').count()) throw new Error('Expected saved recipe deletion');
  }
  if (await page.locator('#results').isVisible()) {
    const first = page.locator('#match-list button').first();
    if (await first.count()) { await first.click(); await page.locator('#details-screen').waitFor({ state: 'visible' }); }
  }
  if (errors.length) throw new Error(`Browser errors: ${errors.join(' | ')}`);
  console.log('E2E check passed');
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
