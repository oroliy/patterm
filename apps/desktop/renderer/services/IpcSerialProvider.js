import { BaseSerialProvider } from '../../../../shared/js/serial/BaseSerialProvider.js';
import { normalizeSerialConfig } from '../../../../shared/js/serial/normalizeSerialConfig.js';

const electronAPI = window.electronAPI;

export class ElectronSerialProvider extends BaseSerialProvider {
    constructor() {
        super();
        this.tabId = null;
        this._subscriptions = [];
    }

    _subscribe() {
        if (this._subscriptions.length) return;
        const onData = electronAPI.onSerialData((tabId, data) => {
            if (this.tabId === tabId) {
                this.emit('data', data);
            }
        });

        const onError = electronAPI.onSerialError((tabId, error) => {
            if (this.tabId === tabId) {
                this.emit('error', new Error(error));
            }
        });

        const onConnected = electronAPI.onSerialConnected((tabId, connected) => {
            if (this.tabId === tabId) {
                this.setConnected(connected);
                if (!connected) {
                    this.emit('close');
                } else {
                    this.emit('open');
                }
            }
        });
        this._subscriptions = [onData, onError, onConnected];
    }

    async open(config, tabName) {
        const normalizedConfig = normalizeSerialConfig(config);
        const result = await electronAPI.createConnection(normalizedConfig, tabName);
        if (!result.success) {
            throw new Error(result.error || 'Failed to open connection');
        }

        this.tabId = result.tabId;
        this._subscribe();
        this.setConfig(normalizedConfig);
        this.setConnected(true);
        this.emit('open', { config: normalizedConfig });
    }

    async write(data) {
        if (!this.isConnected || !this.tabId) {
            throw new Error('Port is not open.');
        }
        const result = await electronAPI.writeSerial(this.tabId, data);
        if (!result) {
            throw new Error('Failed to write data');
        }
    }

    async disconnect() {
        if (this.tabId) {
            await electronAPI.disconnectSerial(this.tabId);
            this.setConnected(false);
        }
        this.cleanup();
    }

    async reconnect() {
        const config = this.getConfig();
        if (!config || !this.tabId) {
            throw new Error('No previous configuration found. Cannot reconnect.');
        }
        this._subscribe();
        try {
            if (!await electronAPI.reconnectSerial(this.tabId)) {
                throw new Error('Failed to reconnect serial port');
            }
            this.setConnected(true);
        } catch (error) {
            this.setConnected(false);
            this.cleanup();
            throw error;
        }
    }

    cleanup() {
        this._subscriptions.forEach((unsubscribe) => unsubscribe());
        this._subscriptions = [];
    }
}

export const IpcSerialProvider = ElectronSerialProvider;
