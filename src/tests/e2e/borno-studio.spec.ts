import { test, expect } from '@playwright/test';

test.describe('Borno Studio Browser E2E', () => {
  test('loads editor, adds Bengali subtitle, persists across reload, and opens export flow', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText('বর্ণ স্টুডিও')).toBeVisible();

    // Add a Bengali subtitle
    await page.getByRole('button', { name: 'সাবটাইটেল যোগ করুন' }).first().click();
    const textarea = page.locator('textarea').first();
    await textarea.fill('নিহান আজ নতুন এক অভিযানে যাচ্ছে!');

    // Save project explicitly
    await page.getByTitle(/সংরক্ষণ করুন/i).click();

    // Reload browser and verify IndexedDB persistence
    await page.reload();
    await expect(page.locator('textarea').first()).toHaveValue('নিহান আজ নতুন এক অভিযানে যাচ্ছে!');

    // Open Media tab and load bundled 5s test video
    await page.getByRole('button', { name: 'মিডিয়া' }).first().click();
    await page.getByRole('button', { name: /টেস্ট ভিডিও লোড করুন/i }).click();
    await expect(page.getByText('test-video.mp4')).toBeVisible({ timeout: 10000 });

    // Open Export Modal and verify export button is enabled
    await page.getByRole('button', { name: /ভিডিও এক্সপোর্ট/i }).click();
    await expect(page.getByRole('button', { name: /এক্সপোর্ট শুরু করুন/i })).toBeEnabled();
  });
});
