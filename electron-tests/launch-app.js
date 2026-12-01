const { _electron: electron } = require('@playwright/test');
const path = require('path');

module.exports = function launchElectronApp(profileDirectory) {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    return electron.launch({
        args: [
            '--no-sandbox',
            `--user-data-dir=${profileDirectory}`,
            path.join(__dirname, '../apps/desktop/main/main.js'),
        ],
        env: {
            ...env,
            ELECTRON_DISABLE_SANDBOX: '1',
            PATTERM_E2E: '1',
            PATTERM_OPEN_DEVTOOLS: '0',
        },
    });
};
