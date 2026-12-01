describe('shared serial abstractions', () => {
    test('Electron reconnect restores IPC events once and cleans up on failure', async () => {
        const { EventEmitter } = require('node:events');
        const ipc = new EventEmitter();
        const subscribe = (event) => (listener) => {
            ipc.on(event, listener);
            return () => ipc.off(event, listener);
        };
        const api = {
            createConnection: jest.fn().mockResolvedValue({ success: true, tabId: 7 }),
            disconnectSerial: jest.fn().mockResolvedValue(true),
            reconnectSerial: jest.fn().mockResolvedValue(true),
            onSerialData: subscribe('data'),
            onSerialError: subscribe('error'),
            onSerialConnected: subscribe('connected'),
        };
        global.window = { electronAPI: api };
        const { ElectronSerialProvider } = require('../src/renderer/services/IpcSerialProvider.js');
        const provider = new ElectronSerialProvider();
        const receive = jest.fn();
        provider.on('data', receive);
        await provider.open({ path: 'COM7' }, 'Test');
        await provider.disconnect();
        expect(ipc.eventNames()).toEqual([]);

        api.reconnectSerial.mockRejectedValueOnce(new Error('port busy'));
        await expect(provider.reconnect()).rejects.toThrow('port busy');
        expect(ipc.eventNames()).toEqual([]);

        await provider.reconnect();
        ipc.emit('data', 8, 'other tab');
        ipc.emit('data', 7, 'after reconnect');
        expect(receive.mock.calls).toEqual([['after reconnect']]);
        await provider.disconnect();
        expect(ipc.eventNames()).toEqual([]);
    });

    test('BaseSerialProvider stores config and state safely', () => {
        const { BaseSerialProvider } = require('../src/shared/js/serial/BaseSerialProvider.js');
        const provider = new BaseSerialProvider();

        provider.setConfig({ baudRate: 9600, parity: 'even' });
        provider.setConnected(true);

        const config = provider.getConfig();
        config.baudRate = 115200;

        expect(provider.getConfig()).toEqual({ baudRate: 9600, parity: 'even' });
        expect(provider.getState()).toEqual({
            isConnected: true,
            config: { baudRate: 9600, parity: 'even' }
        });
    });

    test('BaseSerialProvider manages event listeners', () => {
        const { BaseSerialProvider } = require('../src/shared/js/serial/BaseSerialProvider.js');
        const provider = new BaseSerialProvider();
        const received = [];
        const callback = (payload) => received.push(payload);

        provider.on('data', callback);
        provider.emit('data', 'first');
        provider.off('data', callback);
        provider.emit('data', 'second');

        expect(received).toEqual(['first']);
    });

    test('normalizeSerialConfig merges defaults with overrides', () => {
        const { normalizeSerialConfig } = require('../src/shared/js/serial/normalizeSerialConfig.js');

        expect(normalizeSerialConfig({ baudRate: 57600, parity: 'odd' })).toEqual({
            baudRate: 57600,
            dataBits: 8,
            stopBits: 1,
            parity: 'odd',
            flowControl: 'none'
        });
    });
});
