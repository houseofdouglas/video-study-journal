const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();

  // Navigate to localhost:3000
  await page.goto('http://localhost:3000');

  // Pause for 60 seconds for user to log in
  console.log('Browser launched. Please log in within 60 seconds.');
  await page.waitForTimeout(60000);

  // After login, try to trigger loading videos
  // Assuming the page has some way to load Watch Later, but since HTML is static, perhaps refresh or something
  // For now, just capture console and network
  page.on('console', msg => console.log('PAGE LOG:', msg.text()));
  page.on('requestfailed', request => console.log('FAILED REQUEST:', request.url(), request.failure()));

  // Perhaps click something, but since no elements, just wait
  await page.waitForTimeout(10000);

  // Close
  await browser.close();
})();