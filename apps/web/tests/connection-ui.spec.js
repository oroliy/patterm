import { test, expect } from '@playwright/test';

test.describe('Patterm Web - Connection UI', () => {
    test.beforeEach(async ({ page }) => {
        await page.addInitScript(() => {
            window.serialWrites = [];
            const createEchoPort = () => {
                let controller = null;

                return {
                    connected: false,
                    readable: null,
                    writable: null,
                    getInfo() {
                        return { usbVendorId: 0x1234, usbProductId: 0x5678 };
                    },
                    async open() {
                        this.connected = true;
                        this.readable = new ReadableStream({
                            start(streamController) {
                                controller = streamController;
                                window.receiveSerial = text => controller.enqueue(new TextEncoder().encode(text));
                            },
                        });
                        this.writable = new WritableStream({
                            async write(chunk) {
                                const decoder = new TextDecoder();
                                const text = decoder.decode(chunk);
                                window.serialWrites.push(text);
                                if (window.replyToWrite) {
                                    window.replyToWrite(text);
                                    return;
                                }
                                if (controller) {
                                    controller.enqueue(new TextEncoder().encode(`Echo: ${text}\n`));
                                }
                            },
                        });
                    },
                    async close() {
                        this.connected = false;
                        if (controller) {
                            controller.close();
                            controller = null;
                        }
                    },
                };
            };

            Object.defineProperty(navigator, 'serial', {
                configurable: true,
                value: {
                    async requestPort() {
                        return createEchoPort();
                    },
                },
            });
        });
    });

    test('connects through the dialog and renders the tab in the main window', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        await page.waitForLoadState('networkidle');

        await page.click('#new-tab-btn');
        await expect(page.locator('.connection-dialog')).toBeVisible();

        await page.click('#select-port-btn');
        await expect(page.locator('#selected-port-info')).toContainText('USB VID:PID 1234:5678');

        const connectBtn = page.locator('#connect-btn');
        await expect(connectBtn).toBeEnabled();

        await connectBtn.click();

        await expect(page.locator('.connection-dialog')).not.toBeVisible();
        await expect(page.locator('#empty-state')).toBeHidden();
        await expect(page.locator('#tabs-container .tab')).toHaveCount(1);

        const activeTab = page.locator('.tab-content').filter({ has: page.locator('.input-field') }).first();
        await expect(activeTab).toBeVisible();
        await expect(activeTab.locator('.input-field')).toBeEnabled();
        await expect(activeTab.locator('.input-bar')).toBeHidden();
        await expect(activeTab.locator('.input-field')).toBeFocused();
    });

    test('direct typing and optional composer send the configured line endings', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        await page.click('#new-tab-btn');
        await page.click('#select-port-btn');
        await page.click('#connect-btn');
        const input = page.getByRole('textbox', { name: 'Terminal command' });
        const bar = page.locator('.input-bar');
        const toggle = page.getByRole('button', { name: 'Input bar' });
        await expect(bar).toBeHidden();
        await expect(input).toBeFocused();
        for (let i = 0; i < 2; i++) {
            await page.keyboard.type('ls');
            await page.keyboard.press('Enter');
        }
        await expect.poll(() => page.evaluate(() => window.serialWrites)).toEqual(['ls\n', 'ls\n']);
        await input.fill('one');
        await input.press('Control+Enter');
        await page.keyboard.type('two');
        await toggle.click();
        const composer = page.getByRole('textbox', { name: 'Command in input bar' });
        await expect(composer).toHaveValue('one\ntwo');
        await page.getByLabel('Line ending').selectOption('CRLF');
        await page.getByLabel('Send with').selectOption('modifiedEnter');
        await composer.press('Enter');
        await composer.press('Control+Enter');
        await expect.poll(() => page.evaluate(() => window.serialWrites.at(-1))).toBe('one\ntwo\r\n');
        await composer.fill('draft');
        await toggle.click();
        await expect(input).toBeFocused();
        await expect(input).toHaveValue('draft');
        await page.reload();
        await expect(bar).toBeHidden();
        await toggle.click();
        await expect(page.getByLabel('Line ending')).toHaveValue('CRLF');
        await expect(page.getByLabel('Send with')).toHaveValue('modifiedEnter');
    });

    test('hides only the first exact echo and remembers the display preference', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        await page.click('#new-tab-btn');
        await page.click('#select-port-btn');
        await page.click('#connect-btn');
        await page.evaluate(() => {
            window.replyToWrite = () => {
                window.receiveSerial('pw');
                window.receiveSerial('d\r\n/root\r\npwd\r\nroot@OpenWrt:~# ');
            };
        });
        const editor = page.getByRole('textbox', { name: 'Terminal command' });
        await editor.fill('pwd');
        await editor.press('Enter');
        const rx = page.locator('.rx-data:visible');
        await expect(rx).toHaveCount(3);
        await expect(rx.nth(0)).toContainText('/root');
        await expect(rx.nth(1)).toContainText('pwd');
        await expect(rx.nth(2)).toContainText('root@OpenWrt:~#');
        await page.click('.input-toggle');
        const checkbox = page.getByLabel('Hide command echo');
        await expect(checkbox).toBeChecked();
        await checkbox.uncheck();
        await expect(rx).toHaveCount(4);
        await expect(rx.first()).toContainText('pwd');
        await checkbox.check();
        await expect(rx).toHaveCount(3);
        await checkbox.uncheck();
        await page.reload();
        await page.click('.input-toggle');
        await expect(checkbox).not.toBeChecked();
    });

    test('Tab completes from shell echoes and submits only the unsent part', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        await page.click('#new-tab-btn');
        await page.click('#select-port-btn');
        await page.click('#connect-btn');
        await page.click('.input-toggle');
        const editor = page.locator('.composer-field');
        await page.evaluate(() => {
            window.replyToWrite = wire => {
                if (wire === 'cat /et\t') window.receiveSerial('cat /et');
            };
            window.receiveSerial('shell$ ');
        });
        await expect(page.locator('.rx-data')).toContainText('shell$');
        await editor.fill('cat /et');
        await editor.press('Tab');
        await expect.poll(() => page.evaluate(() => window.serialWrites)).toEqual(['cat /et\t']);
        await page.evaluate(() => window.receiveSerial('c/'));
        await expect(editor).toHaveValue('cat /etc/');
        await editor.press('Tab');
        await editor.pressSequentially('hosts');
        await editor.press('Enter');
        await expect.poll(() => page.evaluate(() => window.serialWrites)).toEqual([
            'cat /et\t', '\t', 'hosts\n',
        ]);
        await expect(page.locator('.tx-data')).toHaveCount(1);
        await expect(page.locator('.tx-data')).toContainText('cat /etc/hosts');
    });

    test('header menu acts on a background tab and persists its new name', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        for (const name of ['First', 'Second']) {
            await page.click('#new-tab-btn');
            await page.click('#select-port-btn');
            await page.locator('#tab-name').fill(name);
            await page.click('#connect-btn');
        }
        const tabs = page.locator('#tabs-container .tab');
        await tabs.first().click({ button: 'right' });
        const menu = page.locator('#context-menu');
        await expect(menu).toBeVisible();
        page.once('dialog', dialog => dialog.accept('Console A'));
        await menu.getByText('Rename Tab', { exact: true }).click();
        await expect(tabs.first()).toContainText('Console A');
        await expect(tabs.last()).toHaveClass(/active/);
        await tabs.first().click({ button: 'right' });
        await menu.getByText('Disconnect', { exact: true }).click();
        await tabs.first().click({ button: 'right' });
        await expect(menu.getByText('Reconnect', { exact: true })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
        await page.reload();
        await expect(tabs.first()).toContainText('Console A');
        await tabs.first().click({ button: 'right' });
        await menu.getByText('Close Tab', { exact: true }).click();
        await expect(tabs).toHaveCount(1);
        await expect(tabs.first()).toContainText('Second');
    });

    test('shows colored listings, updates a progress line, and keeps search readable', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        await page.click('#new-tab-btn');
        await page.click('#select-port-btn');
        await page.click('#connect-btn');
        await expect(page.locator('.input-field')).toBeEnabled();
        await page.evaluate(() => {
            window.receiveSerial('\x1b[1;');
            window.receiveSerial('34mconfigs\x1b[0m  file.txt\r\nLoading 10%');
        });
        const rows = page.locator('.terminal-output .rx-data');
        await expect(rows).toHaveCount(2);
        await expect(rows.first().getByText('configs', { exact: true })).toHaveCSS('font-weight', '700');
        await page.evaluate(() => window.receiveSerial('\rDone\x1b[K\r\n'));
        await expect(rows).toHaveCount(2);
        await expect(rows.last()).toContainText('Done');
        await expect(rows.last()).not.toContainText('10%');
        await page.locator('.terminal-search-input').fill('configs');
        await expect(page.locator('.terminal-search-match')).toHaveText('configs');
        await expect(rows.first()).not.toContainText('[1;34m');
    });

    test('shows transmitted and received data in the main terminal area', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        await page.waitForLoadState('networkidle');

        await page.click('#new-tab-btn');
        await page.click('#select-port-btn');
        await page.click('#connect-btn');

        const activeTab = page.locator('.tab-content').filter({ has: page.locator('.input-field') }).first();
        await expect(activeTab).toBeVisible();

        const inputField = activeTab.locator('.input-field');
        await inputField.fill('AT');
        await activeTab.locator('.input-field').press('Enter');

        const terminal = activeTab.locator('.terminal-display');
        await expect(terminal).toContainText('> AT');
        await expect(terminal).toContainText('Echo: AT');
    });

    test('filters terminal entries within the active tab', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        await page.waitForLoadState('networkidle');

        await page.click('#new-tab-btn');
        await page.click('#select-port-btn');
        await page.click('#connect-btn');

        const activeTab = page.locator('.tab-content').filter({ has: page.locator('.input-field') }).first();
        await expect(activeTab).toBeVisible();

        await activeTab.locator('.input-field').fill('AT+RST');
        await activeTab.locator('.input-field').press('Enter');

        const terminal = activeTab.locator('.terminal-display');
        await expect(terminal).toContainText('> AT+RST');
        await expect(terminal).toContainText('Echo: AT+RST');

        await activeTab.locator('.terminal-search-input').fill('Echo');
        await expect(terminal).toContainText('Echo: AT+RST');
        await expect(terminal).not.toContainText('> AT+RST');

        await activeTab.locator('[data-filter-type="tx"]').click();
        await expect(terminal).not.toContainText('Echo: AT+RST');

        await activeTab.locator('.terminal-search-input').fill('');
        await expect(terminal).toContainText('> AT+RST');
        await expect(terminal).not.toContainText('Echo: AT+RST');

        await activeTab.locator('[data-filter-type="all"]').click();
        await expect(terminal).toContainText('Echo: AT+RST');
        await expect(terminal).toContainText('> AT+RST');
    });

    test('navigates and highlights terminal search results', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        await page.waitForLoadState('networkidle');

        await page.click('#new-tab-btn');
        await page.click('#select-port-btn');
        await page.click('#connect-btn');

        const activeTab = page.locator('.tab-content').filter({ has: page.locator('.input-field') }).first();
        const inputField = activeTab.locator('.input-field');


        await inputField.fill('AT');
        await inputField.press('Enter');
        await inputField.fill('ATI');
        await inputField.press('Enter');

        await activeTab.locator('.terminal-search-input').fill('Echo');
        await expect(activeTab.locator('.terminal-search-count')).toHaveText('1 / 2');
        await expect(activeTab.locator('.terminal-search-current')).toContainText('Echo: AT');
        await expect(activeTab.locator('.terminal-search-match.current')).toHaveCount(1);

        await activeTab.locator('[data-search-nav="next"]').click();
        await expect(activeTab.locator('.terminal-search-count')).toHaveText('2 / 2');
        await expect(activeTab.locator('.terminal-search-current')).toContainText('Echo: ATI');

        await activeTab.locator('.terminal-search-input').press('Shift+Enter');
        await expect(activeTab.locator('.terminal-search-count')).toHaveText('1 / 2');
        await expect(activeTab.locator('.terminal-search-current')).toContainText('Echo: AT');
    });

    test('opens the command palette and runs actions', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        await page.waitForLoadState('networkidle');

        await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+K`);
        const palette = page.locator('#command-palette');
        await expect(palette).toBeVisible();

        const paletteInput = page.locator('#command-palette-input');
        await paletteInput.fill('new connection');
        await page.keyboard.press('Enter');

        await expect(page.locator('.connection-dialog')).toBeVisible();
        await page.click('#cancel-btn');

        await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+K`);
        await paletteInput.fill('toggle theme');
        const html = page.locator('html');
        const initialTheme = await html.getAttribute('data-theme');
        await page.keyboard.press('Enter');
        await expect(html).not.toHaveAttribute('data-theme', initialTheme);
    });

    test('switches theme from the header menu and opens the refreshed about dialog', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        await page.waitForLoadState('networkidle');

        await page.click('#theme-toggle-btn');
        await expect(page.locator('#theme-menu')).toBeVisible();
        await page.locator('[data-theme-value="dark"]').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
        await page.locator('[data-theme-variant="claude"]').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme-variant', 'claude');
        await expect(page.locator('#theme-toggle-btn')).toHaveAttribute('title', 'Theme: Dark · Claude Canvas');

        await page.click('#about-btn');
        const about = page.locator('.about-overlay');
        await expect(about).toBeVisible();
        await expect(about).toContainText('Cross-tab global search');
        await expect(about).toContainText('Web Serial');
        await expect(about).toContainText('Dark · Claude Canvas');
        await about.locator('button:has-text("Close")').click();
        await expect(about).toBeHidden();
    });

    test('restores disconnected tabs and filter state after reload', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        await page.waitForLoadState('networkidle');

        await page.click('#new-tab-btn');
        await page.click('#select-port-btn');
        await page.click('#connect-btn');

        const activeTab = page.locator('.tab-content').filter({ has: page.locator('.input-field') }).first();
        await activeTab.locator('.terminal-search-input').fill('Echo');
        await activeTab.locator('[data-filter-type="tx"]').click();

        await page.reload();
        await page.waitForLoadState('networkidle');

        await expect(page.locator('#tabs-container .tab')).toHaveCount(1);
        const restoredTab = page.locator('.tab-content').filter({ has: page.locator('.input-field') }).first();
        await expect(restoredTab).toBeVisible();
        await expect(restoredTab.locator('.input-field')).toBeDisabled();
        await expect(restoredTab.locator('.terminal-search-input')).toHaveValue('Echo');
        await expect(restoredTab.locator('[data-filter-type="tx"]')).toHaveClass(/active/);
    });

    test('searches across tabs and jumps to the matching terminal entry', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        await page.waitForLoadState('networkidle');

        await page.click('#new-tab-btn');
        await page.click('#select-port-btn');
        await page.click('#connect-btn');

        let activeTab = page.locator('.tab-content').nth(0);
        await expect(activeTab).toBeVisible();
        await activeTab.locator('.input-field').fill('AT');
        await activeTab.locator('.input-field').press('Enter');

        await page.click('#new-tab-btn');
        await page.click('#select-port-btn');
        await page.click('#connect-btn');

        activeTab = page.locator('.tab-content').nth(1);
        await expect(activeTab).toBeVisible();
        await activeTab.locator('.input-field').fill('ATI');
        await activeTab.locator('.input-field').press('Enter');

        await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+Shift+F`);
        const globalSearch = page.locator('#global-search');
        await expect(globalSearch).toBeVisible();

        await page.locator('#global-search-input').fill('ATI');
        await expect(page.locator('.global-search-item')).toHaveCount(2);
        await expect(page.locator('.global-search-item').first()).toContainText('ATI');

        await page.locator('.global-search-item').first().click();
        await expect(globalSearch).toBeHidden();

        const switchedTab = page.locator('.tab-content').nth(1);
        await expect(switchedTab.locator('.terminal-search-input')).toHaveValue('ATI');
        await expect(switchedTab.locator('.terminal-search-current')).toContainText('ATI');
    });

    test('adds a read-only trigger rule and highlights matching terminal entries', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        await page.waitForLoadState('networkidle');

        await page.click('#new-tab-btn');
        await page.click('#select-port-btn');
        await page.click('#connect-btn');

        const activeTab = page.locator('.tab-content').filter({ has: page.locator('.input-field') }).first();
        await activeTab.locator('.terminal-trigger-btn').click();
        await expect(activeTab.locator('.terminal-trigger-panel')).toBeVisible();

        await activeTab.locator('.terminal-trigger-pattern-input').fill('Echo:');
        await activeTab.locator('.terminal-trigger-scope').selectOption('rx');
        await activeTab.locator('.terminal-trigger-highlight').selectOption('info');
        await activeTab.locator('.terminal-trigger-add-btn').click();

        await expect(activeTab.locator('.terminal-trigger-item')).toHaveCount(1);

        await activeTab.locator('.input-field').fill('AT');
        await activeTab.locator('.input-field').press('Enter');

        await expect(activeTab.locator('.terminal-display .terminal-trigger-hit')).toContainText('Echo: AT');
        await expect(activeTab.locator('.terminal-display .terminal-trigger-badge')).toHaveText('Echo:');
    });

    test('runs a simple workflow and waits for a matching response', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        await page.waitForLoadState('networkidle');

        await page.click('#new-tab-btn');
        await page.click('#select-port-btn');
        await page.click('#connect-btn');

        const activeTab = page.locator('.tab-content').filter({ has: page.locator('.input-field') }).first();
        await activeTab.locator('.terminal-workflow-btn').click();
        await expect(activeTab.locator('.terminal-workflow-panel')).toBeVisible();

        await activeTab.locator('.terminal-workflow-name-input').fill('Handshake');
        await activeTab.locator('.terminal-workflow-send-input').fill('AT');
        await activeTab.locator('.terminal-workflow-wait-input').fill('Echo: AT');
        await activeTab.locator('.terminal-workflow-timeout-input').fill('2000');
        await activeTab.locator('.terminal-workflow-add-btn').click();

        await expect(activeTab.locator('.terminal-workflow-item')).toHaveCount(1);
        await activeTab.locator('.terminal-workflow-run-btn').click();

        await expect(activeTab.locator('.terminal-workflow-status')).toHaveText('Passed');
        await expect(activeTab.locator('.terminal-workflow-current-step')).toContainText('complete');
        await expect(activeTab.locator('.terminal-display')).toContainText('> AT');
        await expect(activeTab.locator('.terminal-display')).toContainText('Echo: AT');
    });

    test('groups terminal traffic into transactions and jumps back to the source entry', async ({ page }) => {
        await page.goto('https://localhost:5173/');
        await page.waitForLoadState('networkidle');

        await page.click('#new-tab-btn');
        await page.click('#select-port-btn');
        await page.click('#connect-btn');

        const activeTab = page.locator('.tab-content').filter({ has: page.locator('.input-field') }).first();
        await activeTab.locator('.input-field').fill('AT');
        await activeTab.locator('.input-field').press('Enter');
        await activeTab.locator('.input-field').fill('ATI');
        await activeTab.locator('.input-field').press('Enter');

        await activeTab.locator('.terminal-transaction-btn').click();
        await expect(activeTab.locator('.terminal-transaction-panel')).toBeVisible();
        const transactionItems = activeTab.locator('.terminal-transaction-item');
        expect(await transactionItems.count()).toBeGreaterThanOrEqual(2);
        const atTransaction = transactionItems.filter({ hasText: '> AT' }).first();
        await expect(atTransaction).toContainText('> AT');
        await atTransaction.locator('.terminal-transaction-star-btn').click();
        await expect(atTransaction).toContainText('★ > AT');
        await expect(atTransaction.locator('.terminal-transaction-star-btn')).toHaveText('Unstar');

        await atTransaction.locator('.terminal-transaction-jump-btn').click();
        await expect(activeTab.locator('.terminal-search-current')).toContainText('> AT');
    });
});
