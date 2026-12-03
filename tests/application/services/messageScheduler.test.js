import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

const store = vi.hoisted(() => ({
    getDueScheduledMessages: vi.fn(),
    updateScheduledMessageNextTime: vi.fn(),
    recordRecurringMessageId: vi.fn(),
    forgetRecurringMessageId: vi.fn().mockResolvedValue(undefined),
    deleteScheduledMessage: vi.fn()
}));

// The source is CommonJS, so stub the store through the require cache.
const storePath = require.resolve('../../../src/infrastructure/storage/storedMessageStore.js');
require.cache[storePath] = { id: storePath, filename: storePath, loaded: true, exports: store };
const { MessageScheduler } = require('../../../src/application/services/messageScheduler.js');

describe('MessageScheduler', () => {
    let bot;

    beforeEach(() => {
        vi.clearAllMocks();
        bot = {
            sendMessage: vi.fn().mockResolvedValue({ message_id: 200 }),
            sendPhoto: vi.fn(),
            deleteMessage: vi.fn().mockResolvedValue(true)
        };
    });

    const due = (extra = {}) => ({
        key: 'k', chatId: -1, commandName: 'c', messageContent: 'hi', intervalMs: 1000, ...extra
    });

    it('deletes the previous message and stores the new id', async () => {
        store.getDueScheduledMessages.mockResolvedValue([due({ lastMessageId: 100 })]);
        await new MessageScheduler(bot).checkAndSendMessages();
        expect(store.updateScheduledMessageNextTime).toHaveBeenCalledWith('k', 1000, 200);
        expect(bot.deleteMessage).toHaveBeenCalledWith(-1, 100);
        expect(store.recordRecurringMessageId).toHaveBeenCalledWith(-1, 200);
        expect(store.forgetRecurringMessageId).toHaveBeenCalledWith(-1, 100);
    });

    it('does not delete anything on the first send', async () => {
        store.getDueScheduledMessages.mockResolvedValue([due()]);
        await new MessageScheduler(bot).checkAndSendMessages();
        expect(store.updateScheduledMessageNextTime).toHaveBeenCalledWith('k', 1000, 200);
        expect(bot.deleteMessage).not.toHaveBeenCalled();
    });

    it('keeps the old message when sending fails', async () => {
        bot.sendMessage.mockRejectedValue(new Error('boom'));
        store.getDueScheduledMessages.mockResolvedValue([due({ lastMessageId: 100, nextSendTime: Date.now() })]);
        await new MessageScheduler(bot).checkAndSendMessages();
        expect(bot.deleteMessage).not.toHaveBeenCalled();
    });

    it('re-sends the stored inline keyboard with each occurrence', async () => {
        const replyMarkup = { inline_keyboard: [[{ text: 'Site', url: 'https://example.com' }]] };
        store.getDueScheduledMessages.mockResolvedValue([due({ replyMarkup })]);
        await new MessageScheduler(bot).checkAndSendMessages();
        expect(bot.sendMessage).toHaveBeenCalledWith(-1, 'hi', { reply_markup: replyMarkup });
    });

    it('attaches the keyboard to photo posts', async () => {
        const replyMarkup = { inline_keyboard: [[{ text: 'Site', url: 'https://example.com' }]] };
        bot.sendPhoto.mockResolvedValue({ message_id: 201 });
        store.getDueScheduledMessages.mockResolvedValue([due({
            messageType: 'photo_with_caption',
            photo: { buffer: Buffer.from('x').toString('base64') },
            replyMarkup
        })]);
        await new MessageScheduler(bot).checkAndSendMessages();
        expect(bot.sendPhoto).toHaveBeenCalledWith(-1, expect.any(Buffer), { caption: 'hi', reply_markup: replyMarkup });
    });
});
