const BASIC_COLORS = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

function indexedColor(index) {
    if (index < 16) {
        const name = BASIC_COLORS[index % 8];
        return index < 8 ? 'var(--ansi-' + name + ')' : 'var(--ansi-bright-' + name + ')';
    }
    if (index >= 232) {
        const level = 8 + (index - 232) * 10;
        return 'rgb(' + [level, level, level].join(',') + ')';
    }
    const cube = [0, 95, 135, 175, 215, 255];
    const n = index - 16;
    return 'rgb(' + [cube[Math.floor(n / 36)], cube[Math.floor(n / 6) % 6], cube[n % 6]].join(',') + ')';
}

function graphicStyle(previous, codes) {
    let style = { ...previous };
    for (let i = 0; i < codes.length; i++) {
        const n = codes[i];
        if (n === 0) style = {};
        if (n === 1 || n === 22) style.fontWeight = n === 1 ? 'bold' : '';
        if (n === 3 || n === 23) style.fontStyle = n === 3 ? 'italic' : '';
        if (n === 4 || n === 24) style.textDecoration = n === 4 ? 'underline' : '';
        if (n === 39) delete style.color;
        if (n === 49) delete style.backgroundColor;
        if (n >= 30 && n <= 37) style.color = indexedColor(n - 30);
        if (n >= 90 && n <= 97) style.color = indexedColor(n - 90 + 8);
        if (n >= 40 && n <= 47) style.backgroundColor = indexedColor(n - 40);
        if (n >= 100 && n <= 107) style.backgroundColor = indexedColor(n - 100 + 8);
        if (n === 38 || n === 48) {
            const key = n === 38 ? 'color' : 'backgroundColor';
            const mode = codes[++i];
            if (mode === 5) {
                const index = codes[++i];
                if (index >= 0 && index < 256) style[key] = indexedColor(index);
            } else if (mode === 2) {
                const rgb = codes.slice(i + 1, i + 4);
                if (rgb.length === 3 && rgb.every(v => v >= 0 && v <= 255)) {
                    style[key] = 'rgb(' + rgb.join(',') + ')';
                }
                i += 3;
            }
        }
    }
    return style;
}

export class SerialLineDecoder {
    constructor() {
        this.decoder = new TextDecoder();
        this.style = {};
        this.mode = '';
        this.parameters = '';
        this.resetLine();
    }

    resetLine() {
        this.cells = [];
        this.column = 0;
    }

    snapshot() {
        let text = '';
        const runs = [];
        let previous;
        for (const cell of this.cells) {
            if (previous !== cell.style) {
                runs.push({ start: text.length, style: cell.style });
                previous = cell.style;
            }
            text += cell.char;
        }
        return { text, runs };
    }

    control(final) {
        const params = this.parameters.split(';').map(Number);
        const count = Math.min(params[0] || 1, 65536);
        if (final === 'm') this.style = graphicStyle(this.style, params);
        if (final === 'G') this.column = count - 1;
        if (final === 'D') this.column = Math.max(0, this.column - count);
        if (final === 'C') this.column = Math.min(65536, this.column + count);
        if (final === 'K') {
            if (!params[0]) this.cells.splice(this.column);
            if (params[0] === 2) this.cells = [];
            if (params[0] === 1) {
                this.cells.fill({ char: ' ', style: this.style }, 0, this.column + 1);
            }
        }
    }

    write(data, onLine) {
        const text = typeof data === 'string' ? data : this.decoder.decode(data, { stream: true });
        for (const char of text) {
            if (this.mode === 'string' || this.mode === 'string-escape') {
                if (char === '\x07' || (this.mode === 'string-escape' && char === '\\')) {
                    this.mode = '';
                } else {
                    this.mode = char === '\x1b' ? 'string-escape' : 'string';
                }
            } else if (char === '\x1b') {
                this.mode = 'escape';
            } else if (this.mode === 'escape') {
                this.parameters = '';
                if (char === '[') this.mode = 'csi';
                else if (']P^_X'.includes(char)) this.mode = 'string';
                else this.mode = char >= ' ' && char <= '/' ? 'escape' : '';
            } else if (this.mode === 'csi') {
                if (char >= '@' && char <= '~') {
                    if (/^[\d;]*$/.test(this.parameters)) this.control(char);
                    this.mode = '';
                } else if (this.parameters.length < 128) {
                    this.parameters += char;
                }
            } else if (char === '\n') {
                onLine(this.snapshot());
                this.resetLine();
            } else if (char === '\r') {
                this.column = 0;
            } else if (char === '\b') {
                this.column = Math.max(0, this.column - 1);
            } else if (char === '\t') {
                this.column += 8 - this.column % 8;
            } else if (char >= ' ' && char !== '\x7f') {
                while (this.cells.length < this.column) this.cells.push({ char: ' ', style: this.style });
                this.cells[this.column++] = { char, style: this.style };
            }
        }
    }
}
