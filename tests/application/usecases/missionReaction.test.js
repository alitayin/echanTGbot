import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createRequire } from 'module';

// The handler is CommonJS, so dependencies are swapped through the require cache
const require = createRequire(import.meta.url);
const stub = (relPath, exports) => {
    const id = require.resolve(relPath);
    require.cache[id] = { id, filename: id, loaded: true, exports };
    return exports;
};

const storage = stub('../../../src/infrastructure/storage/missionStorage.js', {
    createMission: vi.fn(),
    getMission: vi.fn(),
    getMissionByMessageId: vi.fn(),
    getAllMissions: vi.fn(),
    hasUserCompletedMission: vi.fn(),
    recordMissionCompletion: vi.fn(),
    deleteMission: vi.fn(),
    updateMissionMessageId: vi.fn(),
});
const { getUserAddress } = stub('../../../src/infrastructure/storage/userAddressStore.js', { getUserAddress: vi.fn() });
const { ensureAddressWithFallback } = stub('../../../src/infrastructure/blockchain/addressUtils.js', {
    ensureAddressWithFallback: vi.fn(),
});
stub('../../../src/infrastructure/blockchain/tokenInfo.js', { resolveTokenAlias: vi.fn(() => 'token') });
const { sendToken, isMnemonicConfigured } = stub('../../../src/infrastructure/blockchain/tokenSender.js', {
    sendToken: vi.fn(),
    isMnemonicConfigured: vi.fn(),
});
stub('../../../src/infrastructure/telegram/promptMessenger.js', { sendPromptMessage: vi.fn() });

const { handleMissionReaction } = require('../../../src/application/usecases/missionHandler.js');

const salute = [{ type: 'emoji', emoji: '🫡' }];
let bot;

function reaction(overrides = {}) {
    return {
        chat: { id: -100 },
        message_id: 5,
        user: { id: 7, username: 'alice' },
        old_reaction: [],
        new_reaction: salute,
        ...overrides,
    };
}

beforeEach(() => {
    vi.clearAllMocks();
    bot = { sendMessage: vi.fn().mockResolvedValue({}) };
    storage.getMissionByMessageId.mockResolvedValue({ id: 'ABC123', description: 'x' });
    storage.hasUserCompletedMission.mockResolvedValue(false);
    storage.recordMissionCompletion.mockResolvedValue(true);
    getUserAddress.mockResolvedValue({ address: 'ecash:qq' });
    isMnemonicConfigured.mockReturnValue(true);
    ensureAddressWithFallback.mockImplementation((a) => a);
    sendToken.mockResolvedValue({ txid: 'abcdefgh' });
});

describe('handleMissionReaction', () => {
    it('pays once for a salute reaction', async () => {
        await handleMissionReaction(reaction(), bot);
        expect(sendToken).toHaveBeenCalledTimes(1);
        expect(storage.recordMissionCompletion).toHaveBeenCalledWith('ABC123', 7, 'alice');
    });

    it('ignores other emojis, removed salutes and anonymous reactions', async () => {
        await handleMissionReaction(reaction({ new_reaction: [{ type: 'emoji', emoji: '👍' }] }), bot);
        await handleMissionReaction(reaction({ old_reaction: salute, new_reaction: salute }), bot);
        await handleMissionReaction(reaction({ user: undefined }), bot);
        expect(sendToken).not.toHaveBeenCalled();
    });

    it('does not pay twice when events race', async () => {
        await Promise.all([handleMissionReaction(reaction(), bot), handleMissionReaction(reaction(), bot)]);
        expect(sendToken).toHaveBeenCalledTimes(1);
    });

    it('does not pay when already completed and DMs the user', async () => {
        storage.hasUserCompletedMission.mockResolvedValue(true);
        await handleMissionReaction(reaction(), bot);
        expect(sendToken).not.toHaveBeenCalled();
        expect(bot.sendMessage).toHaveBeenCalledWith(7, expect.stringContaining('already completed'));
    });
});
