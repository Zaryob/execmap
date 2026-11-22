import { test, expect } from '@playwright/test';

// Browser behaviour and geometry that a DOM-only test cannot verify.
async function revealTools(page) {
  const menu = page.locator('.console-menu');
  if (await menu.isVisible() && await menu.getAttribute('aria-expanded') !== 'true') await menu.click();
}

test('search opens the selected result and highlights the original query', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('./');
  await page.keyboard.press('/');
  const dialog = page.getByRole('dialog', { name: 'execmap / search' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('a').first()).toHaveAttribute('href', /elf-dosyadan-bellege\.html$/);
  await dialog.getByRole('searchbox').fill('p_offset');
  const result = dialog.locator('a[href*="elf-parser-ve-adresler.html"]');
  await expect(result).toHaveAttribute('href', /highlight=p_offset/);
  await result.click();
  await expect(page).toHaveURL(/elf-parser-ve-adresler\.html\?highlight=p_offset$/);
  await expect(page.locator('article mark').first()).toHaveText('p_offset');
  expect(errors).toEqual([]);
});

test('reopening search with the keyboard preserves its original focus target', async ({ page }, testInfo) => {
  await page.goto('./');
  const trigger = testInfo.project.name === 'mobile'
    ? page.getByRole('button', { name: 'Search this site' })
    : page.getByRole('button', { name: 'Search Execmap', exact: true });
  await trigger.click();
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test('topic and text filters work together and reset the empty state', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('./');
  await expect(page.getByRole('searchbox', { name: 'Filter guides' })).toHaveCount(0);
  await page.goto('rehberler/index.html');
  const all = await page.locator('[data-catalog-item]:visible').count();
  expect(all).toBe(26);
  await page.getByRole('button', { name: 'Runtime', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Filter guides' }).fill('eBPF');
  await expect(page.locator('[data-catalog-item]:visible')).toHaveCount(1);
  await expect(page.locator('[data-catalog-item]:visible')).toContainText('eBPF');
  await page.getByRole('searchbox', { name: 'Filter guides' }).fill('sonucyok999');
  await expect(page.locator('#catalog-empty')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('[data-catalog-item]:visible')).toHaveCount(all);
  await expect(page.getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('theme choice survives navigation and the compact menu is usable', async ({ page }, testInfo) => {
  await page.goto('./');
  const mobile = testInfo.project.name === 'mobile';
  if (mobile) {
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  }
  await page.getByRole('button', { name: /^Theme / }).click();
  await page.getByRole('option', { name: 'Light', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Labs', exact: true }).click();
  await expect(page).toHaveURL(/laboratuvarlar\/index\.html$/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  if (mobile) await expect(page.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false');
});

test('copy buttons stay above code and copy the exact source', async ({ page, context }) => {
  const origin = new URL(test.info().project.use.baseURL).origin;
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await page.goto('laboratuvarlar/sembol-secimi.html');
  const blocks = page.locator('.console-code');
  for (const block of await blocks.all()) {
    const geometry = await block.evaluate(element => ({
      buttonBottom: element.querySelector('button').getBoundingClientRect().bottom,
      codeTop: element.querySelector('pre').getBoundingClientRect().top,
    }));
    expect(geometry.buttonBottom).toBeLessThanOrEqual(geometry.codeTop);
  }
  const expected = await blocks.first().locator('code').textContent();
  await blocks.first().getByRole('button', { name: 'Copy code' }).click();
  await expect(blocks.first().getByRole('button', { name: 'Copy code' })).toHaveText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
});

test('reading pages, catalogues and home do not overflow narrow viewports', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'The desktop run checks all viewport widths.');
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ['./', 'tr/', 'tr/rehberler/index.html', 'tr/laboratuvarlar/index.html', 'tr/kaynaklar/index.html', 'laboratuvarlar/sembol-secimi.html', 'kaynak-kutuphanesi.html', 'rehberler/performans-analizine-giris.html', 'rehberler/bpftrace-temelleri.html', 'rehberler/debug-is-akisi.html', 'rehberler/abi.html', 'tr/rehberler/abi.html', 'laboratuvarlar/cpu-profili.html', 'laboratuvarlar/yavas-program-teshisi.html']) {
      await page.goto(route);
      await page.evaluate(() => document.fonts.ready);
      const size = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
      expect(size.document, `${route} at ${width}px`).toBeLessThanOrEqual(size.viewport + 1);
    }
  }
});


test('Turkish navigation, search and catalogue lead to correctly labelled content', async ({ page, baseURL }) => {
  await page.goto('./');
  const language = page.locator('.console-language .console-dropdown-button');
  await revealTools(page);
  await language.click();
  await page.getByRole('option', { name: 'TR', exact: true }).click();
  await expect(page).toHaveURL(/\/tr\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
  await expect(page.getByText('ELF dosyasının yolculuğu', { exact: true })).toBeVisible();
  await expect(page.locator('.route-grid .route-card')).toHaveCount(3);
  await expect(page.locator('.lab-grid .lab-card')).toHaveCount(4);
  await page.getByRole('button', { name: 'Execmap’te ara', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Execmap’te ara' });
  await dialog.getByRole('searchbox').fill('işlev çağrısından');
  const result = dialog.getByRole('link', { name: /İşlev çağrısından Linux sistem çağrısına/ });
  await expect(result).toHaveAttribute('hreflang', 'tr');
  await expect(result).toHaveAttribute('href', /\/tr\/rehberler\/syscall-boundary\.html/);
  await dialog.getByRole('button', { name: 'Aramayı kapat' }).click();
  const menu = page.getByRole('button', { name: 'Menüyü aç', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Ana menü' }).getByRole('link', { name: 'Rehberler', exact: true }).click();
  await expect(page.locator('main h1')).toHaveText('Rehberler');
  await expect(page.locator('.catalog-list a').first()).toHaveAttribute('href', /\/tr\/rehberler\//);
  const query = page.getByRole('searchbox', { name: 'Rehberleri filtrele' });
  await page.getByRole('button', { name: 'Çalışma zamanı', exact: true }).click();
  await expect(page.locator('#catalog-status')).toHaveText('11 / 26 rehber gösteriliyor.');
  await query.fill('uprobe kayıtlarını');
  await expect(page.locator('[data-catalog-item]:visible a').first()).toHaveAttribute('href', /\/tr\/rehberler\/ebpf-ile-olaylar\.html$/);
  await query.fill('sonucyok999');
  await expect(page.getByText('Aramanızla eşleşen rehber bulunamadı.')).toBeVisible();
  await page.getByRole('button', { name: 'Filtreleri temizle' }).click();
  await expect(page.locator('[data-catalog-item]:visible')).toHaveCount(26);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('zaryob-language'))).toBe('tr');
  await revealTools(page);
  await language.click();
  await page.getByRole('option', { name: 'EN', exact: true }).click();
  await expect(page.locator('main h1')).toHaveText('Guides');
  await expect(page).toHaveURL(new URL('rehberler/index.html', baseURL).href);
});

test('English content and controls ignore a saved Turkish preference', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('zaryob-language', 'tr'));
  await page.goto('rehberler/assembly-okuma.html');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('article')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Preparing to read x86-64 assembly');
  await expect(page.locator('.console-language .console-dropdown-value')).toHaveText('en');
  await page.keyboard.press('/');
  const dialog = page.getByRole('dialog', { name: 'execmap / search' });
  await dialog.getByRole('searchbox').fill('INLINING');
  await expect(dialog.locator('a[href*="derleme-farklari.html"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Copy code' }).first()).toBeVisible();
});

test('switching a guide preserves its anchor and opens the Turkish text', async ({ page, baseURL }) => {
  await page.goto('rehberler/elf-dosyadan-bellege.html#program-header-table-segments');
  await revealTools(page);
  await page.locator('.console-language .console-dropdown-button').click();
  await page.getByRole('option', { name: 'TR', exact: true }).click();
  await expect(page).toHaveURL(new URL('tr/rehberler/elf-dosyadan-bellege.html#program-header-table-segments', baseURL).href);
  await expect(page.locator('h1')).toHaveText('Dosyadan belleğe ELF');
  await expect(page.locator('.prose #program-header-table-segments')).toHaveAccessibleName('Program başlığı tablosu: segmentler');
  await expect(page.getByRole('button', { name: 'Kodu kopyala', exact: true }).first()).toBeVisible();
});

test('header controls align and the resources catalogue switches to its counterpart', async ({ page, baseURL }, testInfo) => {
  await page.goto('tr/kaynaklar/index.html');
  const mobile = testInfo.project.name === 'mobile';
  // Narrow screens keep search and menu in the bar; the three tools sit together inside the menu.
  if (mobile) {
    const bar = await Promise.all(['.console-search-compact', '.console-menu'].map(selector => page.locator(selector).boundingBox()));
    expect(new Set(bar.map(control => control.y)).size).toBe(1);
    await revealTools(page);
  }
  const tools = page.locator('.console-tools > *');
  await expect(tools).toHaveCount(3);
  await expect(page.locator('.console-tools > .console-language')).toBeVisible();
  const controls = await Promise.all(['.console-search-open', '.console-theme .console-dropdown-button', '.console-language .console-dropdown-button'].map(selector => page.locator(selector).boundingBox()));
  expect(controls.map(control => control.height)).toEqual([44, 44, 44]);
  if (!mobile) expect(new Set(controls.map(control => control.y)).size).toBe(1);
  await page.locator('.console-language .console-dropdown-button').click();
  await page.getByRole('option', { name: 'EN', exact: true }).click();
  await expect(page).toHaveURL(new URL('kaynaklar/index.html', baseURL).href);
  await expect(page.locator('main h1')).toHaveText('Resources');
});

test('a floating file header keeps the file name readable on narrow screens with large text', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'The compact floating header exists only on narrow screens.');
  const origin = new URL(testInfo.project.use.baseURL).origin;
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = 'html { font-size: 200% !important; }';
    document.head.append(style);
  }));
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 700 });
    for (const route of ['laboratuvarlar/gdb-ilk-inceleme.html', 'laboratuvarlar/derleme-farklari.html']) {
      await page.goto(route);
      await page.evaluate(() => document.fonts.ready);
      const head = page.locator('.code-block > .code-file').first();
      await head.evaluate(element => {
        const block = element.parentElement.getBoundingClientRect();
        window.scrollBy(0, block.top + block.height / 2 - innerHeight / 2);
      });
      await expect(head).toHaveClass(/code-file--stuck/);
      const geometry = await head.evaluate(element => {
        const tab = element.querySelector('.code-tab');
        const copy = element.parentElement.querySelector('.console-copy');
        const box = element.getBoundingClientRect();
        const copyBox = copy.getBoundingClientRect();
        const name = tab.getBoundingClientRect();
        const targets = [...element.querySelectorAll('a, button'), copy].map(item => item.getBoundingClientRect());
        return {
          nameCut: tab.scrollWidth > tab.clientWidth + 1,
          headHeight: box.height,
          rowHeight: parseFloat(getComputedStyle(element).minHeight),
          copyInside: copyBox.top >= box.top - 0.5 && copyBox.bottom <= box.bottom + 0.5,
          copyOverName: copyBox.left < name.right - 0.5 && copyBox.top < name.bottom - 0.5 && copyBox.bottom > name.top + 0.5,
          smallestTarget: Math.min(...targets.map(item => Math.min(item.width, item.height))),
          centres: [element.querySelector('.code-download'), element.querySelector('.console-code-toggle'), copy].map(item => { const r = item.getBoundingClientRect(); return (r.top + r.bottom) / 2; }),
        };
      });
      expect(geometry.nameCut, `${route} at ${width}px`).toBe(false);
      expect(geometry.headHeight, `${route} at ${width}px`).toBeLessThanOrEqual(2 * geometry.rowHeight + 2);
      expect(geometry.copyInside).toBe(true);
      expect(geometry.copyOverName).toBe(false);
      expect(geometry.smallestTarget).toBeGreaterThanOrEqual(44);
      // Download, wrap and Copy share one centre line.
      expect(Math.max(...geometry.centres) - Math.min(...geometry.centres), `${route} at ${width}px`).toBeLessThan(0.5);
    }
  }
  const copy = page.locator('.code-block:has(> .code-file--stuck)').getByRole('button', { name: 'Copy code' });
  await copy.click();
  await expect(copy).toHaveAttribute('data-copy-state', 'copied');
  await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toHaveCount(1);
  await expect(copy).not.toHaveAttribute('data-copy-state', /./, { timeout: 4000 });
});

test('a floating file header keeps the Copy word when the row has room and lines it up with the other buttons', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'The compact floating header exists only on narrow screens.');
  const origin = new URL(testInfo.project.use.baseURL).origin;
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  const float = async () => {
    const head = page.locator('.code-block > .code-file').first();
    await head.evaluate(element => {
      const block = element.parentElement.getBoundingClientRect();
      window.scrollBy(0, block.top + block.height / 2 - innerHeight / 2);
    });
    await expect(head).toHaveClass(/code-file--stuck/);
    return head;
  };
  const measure = head => head.evaluate(element => {
    const copy = element.parentElement.querySelector('.console-copy');
    const tab = element.querySelector('.code-tab').getBoundingClientRect();
    const box = copy.getBoundingClientRect();
    const centre = item => { const r = item.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
    return {
      word: getComputedStyle(copy).fontSize !== '0px' && getComputedStyle(copy, '::before').content === 'none',
      text: copy.textContent.trim(),
      width: box.width,
      overName: box.left < tab.right - 0.5,
      nameCut: element.querySelector('.code-tab').scrollWidth > element.querySelector('.code-tab').clientWidth + 1,
      offsets: [element.querySelector('.code-download'), element.querySelector('.console-code-toggle')].map(item => centre(copy) - centre(item)),
    };
  });
  // 390px wide at 100% text: the whole file name and the word fit in one row.
  await page.setViewportSize({ width: 390, height: 560 });
  await page.goto('laboratuvarlar/derleme-farklari.html');
  await page.evaluate(() => document.fonts.ready);
  let head = await float();
  let geometry = await measure(head);
  expect(geometry.word).toBe(true);
  expect(geometry.text).toBe('Copy');
  expect(geometry.overName).toBe(false);
  expect(geometry.nameCut).toBe(false);
  for (const offset of geometry.offsets) expect(Math.abs(offset)).toBeLessThan(0.5);
  // Copying shows the tick in the same width and is still announced.
  const copy = page.locator('.code-block:has(> .code-file--stuck)').getByRole('button', { name: 'Copy code' });
  await copy.click();
  await expect(copy).toHaveAttribute('data-copy-state', 'copied');
  expect(Math.abs((await copy.boundingBox()).width - geometry.width)).toBeLessThan(0.5);
  await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toHaveCount(1);
  await expect(copy).not.toHaveAttribute('data-copy-state', /./, { timeout: 4000 });
  // Narrower: the word would leave fewer than ten characters of the name, so Copy becomes an icon; it comes back on widening.
  await page.goto('laboratuvarlar/gdb-ilk-inceleme.html');
  await page.evaluate(() => document.fonts.ready);
  head = await float();
  expect((await measure(head)).word).toBe(true);
  await page.setViewportSize({ width: 320, height: 560 });
  await expect(head).not.toHaveClass(/code-file--stuck-word/);
  geometry = await measure(head);
  expect(geometry.word).toBe(false);
  expect(geometry.overName).toBe(false);
  for (const offset of geometry.offsets) expect(Math.abs(offset)).toBeLessThan(0.5);
  await page.setViewportSize({ width: 390, height: 560 });
  await expect(head).toHaveClass(/code-file--stuck-word/);
  expect((await measure(head)).word).toBe(true);
});

test('the ABI explorer compares function entry locations and follows the syscall guide', async ({ page }) => {
  await page.goto('rehberler/index.html');
  await page.getByRole('button', { name: 'ABI and compatibility', exact: true }).click();
  await expect(page.locator('[data-catalog-item]:visible')).toHaveCount(2);
  await page.locator('[data-catalog-item]:visible').getByRole('link', { name: 'Function ABIs and binary compatibility' }).click();

  const explorer = page.locator('[data-abi-explorer]');
  const convention = explorer.getByRole('combobox', { name: 'Function ABI' });
  const count = explorer.getByRole('combobox', { name: 'Argument count' });
  await expect(explorer.getByText('Argument 7 [rsp + 8]', { exact: true })).toBeVisible();
  await convention.selectOption('windows');
  await count.selectOption('5');
  await expect(explorer.getByText('Argument 5 [rsp + 40]', { exact: true })).toBeVisible();
  await expect(explorer.getByText(/32 bytes of shadow space/)).toBeVisible();
  await convention.selectOption('aapcs64');
  await count.selectOption('9');
  await expect(explorer.getByText('Argument 9 [sp]', { exact: true })).toBeVisible();
  await count.selectOption('0');
  await expect(explorer.getByRole('status')).toHaveText('No explicit arguments.');
  await expect(explorer.getByRole('listitem')).toHaveCount(0);
  const viewport = await page.evaluate(() => ({ width: innerWidth, content: document.documentElement.scrollWidth }));
  expect(viewport.content).toBeLessThanOrEqual(viewport.width + 1);

  await page.locator('article').getByRole('link', { name: 'From a function call to a Linux system call' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('From a function call to a Linux system call');
  await expect(page.getByRole('link', { name: 'Syscall conventions reference' })).toHaveAttribute('href', 'https://zaryob.github.io/syscall/#conventions');
  await expect(page.getByRole('link', { name: 'Download pread-boundary.c' })).toHaveAttribute('download', 'pread-boundary.c');
});
