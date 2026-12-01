const { SerialLineDecoder } = require('../shared/js/terminal/SerialLineDecoder.js');

test('decodes split UTF-8 and ANSI before recording searchable text and color runs', () => {
    const decoder = new SerialLineDecoder();
    const lines = [];
    const data = new TextEncoder().encode('\x1b[1;34m目录\x1b[0m  ok\r\n');
    for (const byte of data) decoder.write(Uint8Array.of(byte), line => lines.push(line));
    expect(lines).toEqual([{
        text: '目录  ok',
        runs: [
            { start: 0, style: { fontWeight: 'bold', color: 'var(--ansi-blue)' } },
            { start: 2, style: {} },
        ],
    }]);
});

test('rewrites progress and consumes split terminal title sequences', () => {
    const decoder = new SerialLineDecoder();
    const lines = [];
    const write = data => decoder.write(data, line => lines.push(line.text));
    write('Progress 80%');
    expect(decoder.snapshot().text).toBe('Progress 80%');
    write('\rOK!\b\x1b[K\x1b]0;ignored');
    write('\x1b\\\r');
    write('\nready\tgo\n');
    expect(lines).toEqual(['OK', 'ready   go']);
});
