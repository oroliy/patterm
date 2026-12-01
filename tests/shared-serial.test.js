describe('shared serial abstractions', () => {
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
