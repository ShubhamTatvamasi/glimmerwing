import { expect, test } from '@playwright/test';

const openGame = async (page: import('@playwright/test').Page) => {
  await page.goto('/glimmerwing/');
  await expect(page.getByRole('heading', { name: 'GLIMMERWING EXPRESS' })).toBeVisible();
};

test('menu, settings, keyboard controls, pause, and resume work without runtime errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openGame(page);

  await page.getByRole('button', { name: 'SETTINGS', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await page.locator('.setting-row').filter({ hasText: 'Reduced motion' }).locator('input').check();
  await page.getByRole('button', { name: 'DONE' }).click();

  await page.getByRole('button', { name: 'BEGIN ROUTE' }).click();
  await expect(page.locator('.score-block')).toBeVisible();
  await page.keyboard.down('d');
  await page.waitForTimeout(350);
  await page.keyboard.up('d');
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Pause game' }).click();
  await expect(page.getByRole('heading', { name: 'Catch your breath.' })).toBeVisible();
  await page.getByRole('button', { name: 'RESUME ROUTE' }).click();
  await expect(page.getByRole('button', { name: 'Pause game' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('assist mode and left-handed preference persist into a new run', async ({ page }) => {
  await openGame(page);
  await page.getByRole('button', { name: 'SETTINGS', exact: true }).click();
  await page.locator('.setting-row').filter({ hasText: 'Assist mode' }).locator('input').check();
  await page.locator('.setting-row').filter({ hasText: 'Left-handed controls' }).locator('input').check();
  await page.getByRole('button', { name: 'DONE' }).click();
  await page.getByRole('button', { name: 'BEGIN ROUTE' }).click();
  await expect(page.locator('.hearts span')).toHaveCount(5);
  await expect(page.locator('.game-shell')).toHaveClass(/left-handed/);

  await page.reload();
  await page.getByRole('button', { name: 'SETTINGS', exact: true }).click();
  await expect(page.locator('.setting-row').filter({ hasText: 'Assist mode' }).locator('input')).toBeChecked();
  await expect(page.locator('.setting-row').filter({ hasText: 'Left-handed controls' }).locator('input')).toBeChecked();
});

test.describe('mobile touch layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });

  test('joystick and dash support pointer input and DPR is capped at two', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openGame(page);
    await page.getByRole('button', { name: 'BEGIN ROUTE' }).tap();

    const joystick = page.getByRole('button', { name: /Movement joystick/ });
    const dash = page.getByRole('button', { name: 'Dash', exact: true });
    await expect(joystick).toBeVisible();
    await expect(dash).toBeVisible();

    const box = await joystick.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      await page.mouse.move(box.x + 90, box.y + box.height - 110);
      await page.mouse.down();
      await page.mouse.move(box.x + 135, box.y + box.height - 130, { steps: 5 });
      await expect(page.locator('.joystick-base')).toBeVisible();
      await page.mouse.up();
      await expect(page.locator('.joystick-base')).toHaveCount(0);
    }

    await dash.tap();
    await expect(page.locator('.dash-button')).toBeDisabled();
    await expect(page.locator('.dash-button')).toBeEnabled({ timeout: 4000 });

    const dimensions = await page.evaluate(() => {
      const canvas = document.querySelector('canvas')!;
      return { width: canvas.width, expected: window.innerWidth * 2, scrollY: window.scrollY };
    });
    expect(dimensions.width).toBeLessThanOrEqual(dimensions.expected + 1);
    expect(dimensions.scrollY).toBe(0);
    expect(errors).toEqual([]);
  });
});
