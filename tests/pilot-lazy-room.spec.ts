import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('la sala compartida se descarga al entrar, no al abrir Plaza', async ({ page }) => {
  const roomRequests: string[] = [];
  page.on('request', request => {
    if (/\/assets\/SharedRoom-[^/]+\.js(?:\?|$)/.test(request.url())) roomRequests.push(request.url());
  });
  await page.goto('/#plaza');
  await expect(page.getByRole('main')).toBeVisible();
  expect(roomRequests).toHaveLength(0);
  await page.goto('/#shared');
  await expect(page.getByRole('button', { name: 'Crear cuenta', exact: true })).toBeVisible();
  expect(roomRequests).toHaveLength(1);
});

test('un fallo de descarga de la sala permite recuperarse sin ocultar la navegación', async ({ page }, info) => {
  if (info.project.name === 'pilot-mobile') await page.setViewportSize({ width: 320, height: 720 });
  await page.route('**/assets/SharedRoom-*.js', route => route.abort('failed'));
  await page.goto('/#plaza');
  await page.goto('/#shared');
  await expect(page.getByRole('alert')).toContainText('No pudimos cargar el encuentro');
  await expect(page.getByRole('navigation').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).include('[role="alert"]').withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([]);
  await page.screenshot({ path: info.outputPath('recuperacion-sala.png'), fullPage: true });
  await page.unroute('**/assets/SharedRoom-*.js');
  await page.getByRole('button', { name: 'Recargar página' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Crear cuenta', exact: true })).toBeVisible();
});
