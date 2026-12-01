const { _electron: electron } = require('@playwright/test');
const path = require('path');

module.exports = function launchElectronApp(profileDirectory) {
    return electron.launch({
        args: [
            '--no-sandbox',
            `--user-data-dir=${profileDirectory}`,
            path.join(__dirname, '../src/main/main.js'),
        ],
        env: {
            ...process.env,
            ELECTRON_DISABLE_SANDBOX: '1',
            PATTERM_E2E: '1',
            PATTERM_OPEN_DEVTOOLS: '0',
        },
    });
};
