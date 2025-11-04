const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: false, channel: 'msedge' });
  const context = await browser.newContext();
  const page = await context.newPage();

  // Navigate to auth
  await page.goto('http://localhost:3000/auth/google');

  // Wait for Google login page
  await page.waitForURL('https://accounts.google.com/**');

  // Click the account (assume only one)
  const account = page.locator('.wLBAL').first();
  if (await account.isVisible()) {
    await account.click();
  }

  // Accept permissions if prompted
  const allowButton = page.locator('text=Allow').or(page.locator('text=Continue'));
  if (await allowButton.isVisible()) {
    await allowButton.click();
  }

  // Wait for redirect back
  await page.waitForURL('http://localhost:3000');

  // Now, check if videos load
  // Monitor network for /api/videos
  const responsePromise = page.waitForResponse('**/api/videos');
  // Trigger the load, perhaps refresh or click something
  await page.reload();
  const response = await responsePromise;
  console.log('Response status:', response.status());
  if (response.status() === 200) {
    const data = await response.json();
    console.log('Videos loaded:', data);
  } else {
    console.log('Error loading videos');
  }

  await browser.close();
})();