import { formatTimestamp, formatBytes, isScrolledToBottom, scrollToBottom } from '../helpers.js';
import { MAX_TERMINAL_LINES } from '../constants.js';
import {
    createTerminalEntry,
    filterTerminalEntries,
    findTerminalEntryMatchRanges,
    normalizeTerminalEntryText
} from '../terminal/terminalEntries.js';
import { findMatchingTriggerRules, normalizeTriggerRules } from '../terminal/triggerRules.js';
import { assignEntryToTransactions } from '../terminal/transactions.js';
import { SerialLineDecoder } from '../terminal/SerialLineDecoder.js';

export class TerminalComponent {
    constructor(container, options = {}) {
        this.container = container;
        this.terminal = container;
        this.viewport = options.viewport || container;
        this.onPartialEntry = options.onPartialEntry;
        this.onSearchStateChange = options.onSearchStateChange || null;
        this.onTransactionsChange = options.onTransactionsChange || null;
        this.saveContent = typeof options.saveContent === 'function' ? options.saveContent : null;
        this.autoScroll = options.autoScroll ?? true;
        this.showTimestamps = options.showTimestamps ?? true;
        this.transactionWindowMs = options.transactionWindowMs ?? 1000;
        this.lastLogLine = null;
        this.lineCount = 0;
        this.maxLines = options.maxLines ?? MAX_TERMINAL_LINES;
        this.rx = new SerialLineDecoder();
        this.partialEntry = null;
        this.expectedEchoes = [];
        this.hideEcho = true;
        this.flushTimer = null;
        this.entries = [];
        this.visibleEntries = [];
        this.transactions = [];
        this.triggerRules = normalizeTriggerRules(options.triggerRules);
        this.filters = {
            search: '',
            type: 'all'
        };
        this.currentMatchIndex = 0;
        this.lastRenderMeta = {
            totalMatches: 0,
            currentMatch: 0
        };
    }

    appendData(data, type = 'rx') {
        if (type !== 'rx') return [this.appendLine(this.normalizeData(data), type)];
        const entries = [];
        clearTimeout(this.flushTimer);
        const chunk = data?.type === 'Buffer' ? Uint8Array.from(data.data) : data;
        this.rx.write(Array.isArray(chunk) ? Uint8Array.from(chunk) : chunk, (line) => {
            entries.push(this.publishReceivedLine(line, true));
            this.partialEntry = null;
        });
        if (this.rx.cells.length || this.partialEntry) {
            this.flushTimer = setTimeout(() => {
                this.partialEntry = this.publishReceivedLine(this.rx.snapshot());
                this.onPartialEntry?.(this.partialEntry);
            }, 50);
        }
        return entries;
    }

    normalizeData(data) {
        return normalizeTerminalEntryText(data);
    }

    publishReceivedLine(line, complete = false) {
        const expected = this.expectedEchoes[0];
        const echo = Boolean(complete && expected && Date.now() <= expected.expires &&
            (expected.lines[0] === line.text || expected.prompt + expected.lines[0] === line.text));
        if (expected && complete) {
            if (echo) expected.lines.shift();
            expected.prompt = '';
            if (!echo || !expected.lines.length) this.expectedEchoes.shift();
        }
        const entry = this.partialEntry;
        if (!entry) return this.appendLine(line.text, 'rx', true, line.runs, echo);
        Object.assign(entry, line, { commandEcho: echo });
        entry.triggerMatches = findMatchingTriggerRules(entry, this.triggerRules);
        if (this.hasActiveFilters()) {
            this.renderEntries();
        } else {
            const row = this.terminal.querySelector('[data-entry-id="' + entry.id + '"]');
            if (row) row.replaceWith(this.createEntryRow(entry));
        }
        return entry;
    }

    appendLine(text, type, hasNewline = true, runs = [], commandEcho = false) {
        const entry = createTerminalEntry({
            text,
            type,
            timestamp: new Date()
        });
        entry.runs = runs;
        entry.commandEcho = commandEcho;
        const transactionResult = assignEntryToTransactions(entry, this.transactions, {
            windowMs: this.transactionWindowMs
        });
        const nextEntry = transactionResult.entry;
        this.transactions = transactionResult.transactions;
        nextEntry.triggerMatches = findMatchingTriggerRules(nextEntry, this.triggerRules);

        this.entries.push(nextEntry);
        if (this.entries.length > this.maxLines) {
            this.entries.splice(0, this.entries.length - this.maxLines);
        }

        if (this.hasActiveFilters()) {
            this.renderEntries();
            this.notifyTransactionsChange();
            return nextEntry;
        }

        this.appendEntry(nextEntry, hasNewline, false);
        this.notifyTransactionsChange();
        return nextEntry;
    }

    appendEntry(entry, hasNewline = true, isCurrentMatch = false) {
        if (this.lineCount >= this.maxLines) {
            this.pruneOldLines();
        }

        if (this.lastLogLine && this.canAppendToLastLine(entry.type)) {
            const textNode = document.createTextNode(entry.text);
            this.lastLogLine.appendChild(textNode);
        } else if (entry.text.length > 0 || hasNewline) {
            const line = this.createEntryRow(entry, isCurrentMatch);
            this.terminal.appendChild(line);
            this.lastLogLine = line;
            this.lineCount++;
        }

        if (hasNewline) {
            this.lastLogLine = null;
        }

        this.maybeScrollToBottom();
    }

    createEntryRow(entry, current = false) {
        const row = this.createLineElement(entry.type);
        row.dataset.entryId = entry.id;
        row.hidden = Boolean(this.hideEcho && entry.commandEcho);
        row.classList.toggle('terminal-search-current', current);
        this.applyTriggerClasses(row, entry);
        if (this.showTimestamps) row.appendChild(this.createTimestampSpan(entry.timestamp));
        this.appendTriggerBadges(row, entry);
        this.appendEntryText(row, entry, current);
        return row;
    }

    appendStyledText(parent, entry, start, end) {
        const runs = entry.runs || [];
        if (!runs.length) {
            parent.appendChild(document.createTextNode(entry.text.slice(start, end)));
            return;
        }
        runs.forEach((run, i) => {
            const from = Math.max(start, run.start);
            const to = Math.min(end, runs[i + 1]?.start ?? entry.text.length);
            if (from >= to) return;
            const value = entry.text.slice(from, to);
            if (!Object.keys(run.style).length) {
                parent.appendChild(document.createTextNode(value));
                return;
            }
            const span = document.createElement('span');
            Object.assign(span.style, run.style);
            span.textContent = value;
            parent.appendChild(span);
        });
    }

    appendEntryText(line, entry, isCurrentMatch) {
        const matchRanges = this.getEntryMatchRanges(entry);

        if (matchRanges.length === 0) {
            this.appendStyledText(line, entry, 0, entry.text.length);
            return;
        }

        let cursor = 0;
        matchRanges.forEach((range) => {
            if (range.start > cursor) {
                this.appendStyledText(line, entry, cursor, range.start);
            }

            const match = document.createElement('mark');
            match.className = 'terminal-search-match';
            if (isCurrentMatch) {
                match.classList.add('current');
            }
            this.appendStyledText(match, entry, range.start, range.end);
            line.appendChild(match);
            cursor = range.end;
        });

        if (cursor < entry.text.length) {
            this.appendStyledText(line, entry, cursor, entry.text.length);
        }
    }

    getEntryMatchRanges(entry) {
        return findTerminalEntryMatchRanges(entry.text, this.filters.search);
    }

    createLineElement(type) {
        const line = document.createElement('div');
        line.className = `${type}-data`;
        return line;
    }

    applyTriggerClasses(line, entry) {
        if (!Array.isArray(entry.triggerMatches) || entry.triggerMatches.length === 0) {
            return;
        }

        line.classList.add('terminal-trigger-hit');
        entry.triggerMatches.forEach((match) => {
            line.classList.add(`terminal-trigger-${match.highlight}`);
        });
    }

    appendTriggerBadges(line, entry) {
        if (!Array.isArray(entry.triggerMatches) || entry.triggerMatches.length === 0) {
            return;
        }

        entry.triggerMatches.forEach((match) => {
            const badge = document.createElement('span');
            badge.className = `terminal-trigger-badge terminal-trigger-badge-${match.highlight}`;
            badge.textContent = match.name;
            line.appendChild(badge);
        });
    }

    canAppendToLastLine(type) {
        return this.lastLogLine && this.lastLogLine.classList.contains(type + '-data');
    }

    createTimestampSpan(timestamp = new Date()) {
        const tsSpan = document.createElement('span');
        tsSpan.className = 'timestamp';
        tsSpan.textContent = formatTimestamp(timestamp);
        return tsSpan;
    }

    pruneOldLines() {
        const linesToRemove = Math.floor(this.maxLines * 0.1);
        for (let i = 0; i < linesToRemove; i++) {
            if (this.terminal.firstChild) {
                this.terminal.removeChild(this.terminal.firstChild);
                this.lineCount--;
            }
        }
    }

    maybeScrollToBottom() {
        if (this.autoScroll) {
            scrollToBottom(this.viewport);
        }
    }

    appendText(text) {
        return this.appendData(text, 'rx');
    }

    finishReceivedLine() {
        clearTimeout(this.flushTimer);
        if (this.rx.cells.length || this.partialEntry) {
            this.publishReceivedLine(this.rx.snapshot());
        }
        this.rx.resetLine();
        this.partialEntry = null;
    }

    endReceiveStream() {
        this.finishReceivedLine();
        this.expectedEchoes = [];
        this.rx = new SerialLineDecoder();
    }

    expectCommandEcho(data, prompt) {
        if (prompt === undefined) this.finishReceivedLine();
        const text = this.normalizeData(data).replace(/(?:\r\n|\n|\r)$/, '');
        if (!text) return null;
        const lines = text.split(/\r\n|\n|\r/);
        const expected = { lines, prompt: prompt || '', expires: Date.now() + 5000 };
        this.expectedEchoes = this.expectedEchoes.filter(item => item.expires >= Date.now());
        this.expectedEchoes.push(expected);
        return expected;
    }

    cancelCommandEcho(expected) {
        this.expectedEchoes = this.expectedEchoes.filter(item => item !== expected);
    }

    setHideEcho(enabled) {
        if (this.hideEcho === enabled) return;
        this.hideEcho = enabled;
        this.renderEntries();
    }

    appendTransmitted(data) {
        const text = this.normalizeData(data).replace(/(?:\r\n|\n|\r)$/, '');
        return this.appendLine(`> ${text}`, 'tx', true);
    }

    appendError(error) {
        const text = error instanceof Error ? error.message : String(error);
        return this.appendLine(`Error: ${text}`, 'error');
    }

    appendInfo(message) {
        return this.appendLine(`[INFO] ${message}`, 'info');
    }

    clear() {
        this.terminal.innerHTML = '';
        this.expectedEchoes = [];
        this.lastLogLine = null;
        this.lineCount = 0;
        clearTimeout(this.flushTimer);
        this.rx = new SerialLineDecoder();
        this.partialEntry = null;
        this.entries = [];
        this.visibleEntries = [];
        this.transactions = [];
        this.currentMatchIndex = 0;
        this.lastRenderMeta = {
            totalMatches: 0,
            currentMatch: 0
        };
        this.notifySearchStateChange();
        this.notifyTransactionsChange();
    }

    getContent() {
        return Array.from(this.terminal.children).filter(row => !row.hidden).map(row => row.textContent).join('\n');
    }

    getHTML() {
        return this.terminal.innerHTML;
    }

    setAutoScroll(enabled) {
        this.autoScroll = enabled;
    }

    isAutoScrollEnabled() {
        return this.autoScroll;
    }

    setShowTimestamps(enabled) {
        this.showTimestamps = enabled;
    }

    setMaxLines(maxLines) {
        this.maxLines = maxLines;
    }

    getLineCount() {
        return this.lineCount;
    }

    scrollToTop() {
        this.viewport.scrollTop = 0;
    }

    scrollToEnd() {
        scrollToBottom(this.viewport);
    }

    scrollToLine(lineNumber) {
        const lines = this.terminal.children;
        if (lineNumber >= 0 && lineNumber < lines.length) {
            lines[lineNumber].scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }

    selectAll() {
        const range = document.createRange();
        range.selectNodeContents(this.terminal);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
    }

    copySelection() {
        const selection = window.getSelection();
        if (selection.rangeCount > 0) {
            return navigator.clipboard.writeText(selection.toString());
        }
        return Promise.reject(new Error('No text selected'));
    }

    copyAll() {
        return navigator.clipboard.writeText(this.getContent());
    }

    async saveToFile(defaultFileName = null) {
        const content = this.getContent();
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
        const fileName = defaultFileName || `terminal-${timestamp}.txt`;
        return this.persistContent(content, fileName);
    }

    applyStyles(styles) {
        Object.assign(this.terminal.style, styles);
    }

    resetStyles() {
        this.terminal.removeAttribute('style');
    }

    setFilters(filters = {}) {
        const previousSearch = this.filters.search;
        this.filters = {
            ...this.filters,
            ...filters
        };
        if ((filters.search ?? previousSearch) !== previousSearch) {
            this.currentMatchIndex = 0;
        }
        this.renderEntries();
    }

    setTriggerRules(rules = []) {
        this.triggerRules = normalizeTriggerRules(rules);
        this.entries.forEach((entry) => {
            entry.triggerMatches = findMatchingTriggerRules(entry, this.triggerRules);
        });
        this.renderEntries();
        return this.getTriggerRules();
    }

    getTriggerRules() {
        return this.triggerRules.map((rule) => ({ ...rule }));
    }

    getTransactions() {
        return this.transactions.map((transaction) => ({
            ...transaction,
            counts: { ...transaction.counts },
            entryIds: [...transaction.entryIds],
        }));
    }

    getTransactionById(transactionId) {
        if (!transactionId) {
            return null;
        }

        return this.transactions.find((transaction) => transaction.id === transactionId) || null;
    }

    getEntriesForTransaction(transactionId) {
        const transaction = this.getTransactionById(transactionId);
        if (!transaction) {
            return [];
        }

        const entryIds = new Set(transaction.entryIds);
        return this.entries.filter((entry) => entryIds.has(entry.id));
    }

    getTransactionFailureReason(transactionId) {
        const entries = this.getEntriesForTransaction(transactionId);
        const failureEntry = entries.find((entry) => entry.type === 'error');
        return failureEntry ? failureEntry.text : '';
    }

    toggleTransactionStar(transactionId) {
        const transaction = this.getTransactionById(transactionId);
        if (!transaction) {
            return null;
        }

        transaction.starred = !transaction.starred;
        this.notifyTransactionsChange();
        return {
            ...transaction,
            counts: { ...transaction.counts },
            entryIds: [...transaction.entryIds],
        };
    }

    renameTransaction(transactionId, summary) {
        const transaction = this.getTransactionById(transactionId);
        const nextSummary = String(summary || '').trim();
        if (!transaction || !nextSummary) {
            return null;
        }

        transaction.summary = nextSummary;
        this.notifyTransactionsChange();
        return {
            ...transaction,
            counts: { ...transaction.counts },
            entryIds: [...transaction.entryIds],
        };
    }

    formatTransactionContent(transactionId) {
        const transaction = this.getTransactionById(transactionId);
        if (!transaction) {
            return '';
        }

        const lines = this.getEntriesForTransaction(transactionId).map((entry) => {
            const timestamp = new Date(entry.timestamp).toISOString();
            return `[${timestamp}] [${String(entry.type || 'info').toUpperCase()}] ${entry.text}`;
        });

        return lines.join('\n');
    }

    formatTransactionsContent(transactionIds = []) {
        return transactionIds
            .map((transactionId) => {
                const transaction = this.getTransactionById(transactionId);
                if (!transaction) {
                    return '';
                }

                const header = `=== ${transaction.summary || transaction.id} (${transaction.id}) ===`;
                const body = this.formatTransactionContent(transactionId);
                return body ? `${header}\n${body}` : header;
            })
            .filter(Boolean)
            .join('\n\n');
    }

    copyTransaction(transactionId) {
        const content = this.formatTransactionContent(transactionId);
        if (!content) {
            return Promise.reject(new Error('Transaction not found'));
        }

        return navigator.clipboard.writeText(content);
    }

    async exportTransaction(transactionId, defaultFileName = null) {
        const transaction = this.getTransactionById(transactionId);
        const content = this.formatTransactionContent(transactionId);
        if (!transaction || !content) {
            return false;
        }

        const timestamp = new Date(transaction.startedAt).toISOString().replace(/[:.]/g, '-').slice(0, -5);
        const slug = (transaction.summary || 'transaction')
            .replace(/^>\s*/, '')
            .replace(/[^a-z0-9]+/gi, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 40)
            .toLowerCase() || 'transaction';
        const fileName = defaultFileName || `${slug}-${timestamp}.txt`;
        return this.persistContent(content, fileName);
    }

    async exportTransactions(transactionIds = [], defaultFileName = null) {
        const content = this.formatTransactionsContent(transactionIds);
        if (!content) {
            return false;
        }

        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
        const fileName = defaultFileName || `transactions-${timestamp}.txt`;
        return this.persistContent(content, fileName);
    }

    async persistContent(content, fileName) {
        if (this.saveContent) {
            return this.saveContent(content, fileName);
        }

        const blob = new Blob([content], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        return true;
    }

    getFilters() {
        return { ...this.filters };
    }

    hasActiveFilters() {
        return Boolean(this.filters.search.trim()) || this.filters.type !== 'all';
    }

    renderEntries() {
        const previousAutoScroll = this.autoScroll;
        this.autoScroll = false;
        this.terminal.innerHTML = '';
        this.lastLogLine = null;
        this.lineCount = 0;

        this.visibleEntries = filterTerminalEntries(this.entries, this.filters)
            .filter(entry => !this.hideEcho || !entry.commandEcho);
        const totalMatches = this.visibleEntries.length;

        if (totalMatches === 0) {
            this.currentMatchIndex = 0;
        } else if (this.currentMatchIndex >= totalMatches) {
            this.currentMatchIndex = totalMatches - 1;
        }

        this.visibleEntries.forEach((entry, index) => {
            this.appendEntry(entry, true, totalMatches > 0 && index === this.currentMatchIndex);
        });

        this.lastRenderMeta = {
            totalMatches,
            currentMatch: totalMatches > 0 ? this.currentMatchIndex + 1 : 0
        };

        this.autoScroll = previousAutoScroll;
        this.maybeScrollToBottom();
        this.scrollCurrentMatchIntoView();
        this.notifySearchStateChange();
    }

    getSearchState() {
        return { ...this.lastRenderMeta };
    }

    navigateSearchResults(direction = 1) {
        const totalMatches = this.visibleEntries.length;
        if (totalMatches === 0) {
            return this.getSearchState();
        }

        const normalizedDirection = direction < 0 ? -1 : 1;
        this.currentMatchIndex =
            (this.currentMatchIndex + normalizedDirection + totalMatches) % totalMatches;
        this.renderEntries();
        return this.getSearchState();
    }

    focusEntry(entryId, filters = null) {
        if (filters) {
            this.filters = {
                ...this.filters,
                ...filters
            };
        }

        this.visibleEntries = filterTerminalEntries(this.entries, this.filters)
            .filter(entry => !this.hideEcho || !entry.commandEcho);
        const entryIndex = this.visibleEntries.findIndex((entry) => entry.id === entryId);
        if (entryIndex === -1) {
            this.renderEntries();
            return false;
        }

        this.currentMatchIndex = entryIndex;
        this.renderEntries();
        return true;
    }

    scrollCurrentMatchIntoView() {
        const currentLine = this.terminal.querySelector('.terminal-search-current');
        if (!currentLine) {
            return;
        }

        currentLine.scrollIntoView({
            behavior: 'smooth',
            block: 'center'
        });
    }

    notifySearchStateChange() {
        this.onSearchStateChange?.(this.getSearchState());
    }

    notifyTransactionsChange() {
        this.onTransactionsChange?.(this.getTransactions());
    }
}
