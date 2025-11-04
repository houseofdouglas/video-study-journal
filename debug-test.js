const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();

  console.log('Navigating to http://localhost:3000');
  await page.goto('http://localhost:3000');

  console.log('Waiting 60 seconds for login...');
  await page.waitForTimeout(60000);

  console.log('Attempting to fetch /api/videos...');
  try {
    const response = await page.request.get('http://localhost:3000/api/videos');
    const json = await response.json();
    console.log('Response status:', response.status());
    console.log('Response body:', JSON.stringify(json, null, 2));
  } catch (error) {
    console.error('Error fetching videos:', error.message);
  }

  // Keep browser open for manual inspection
  console.log('Browser is open for manual inspection. Close it when done.');
  // await browser.close(); // Uncomment to close automatically
})();