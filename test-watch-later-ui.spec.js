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

  // Wait for page to load
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000); // Extra wait for JS

  // Wait for the page to load and dropdown to appear
  await page.waitForSelector('#playlistSelect');

  // Check if Watch Later option exists
  const watchLaterOption = page.locator('#playlistSelect option').filter({ hasText: 'Watch Later' });
  if (await watchLaterOption.isVisible()) {
    await page.selectOption('#playlistSelect', { label: 'Watch Later' });
    // Wait for videos to load
    await page.waitForTimeout(2000);
  } else {
    console.log('Watch Later playlist not found in dropdown');
  }

  // Check that videos are loaded in the UI
  const videoItems = page.locator('.video-list li');
  const count = await videoItems.count();
  console.log(`Found ${count} videos in the UI`);

  if (count > 0) {
    // Check first video title is not from hardcoded (which start with "Chapter")
    const firstTitle = await videoItems.first().textContent();
    console.log(`First video title: ${firstTitle}`);
    if (!firstTitle.startsWith('Chapter')) {
      console.log('Videos loaded from API successfully');
    } else {
      console.log('Videos appear to be hardcoded samples');
    }
  } else {
    console.log('No videos loaded');
  }

  await browser.close();
})();