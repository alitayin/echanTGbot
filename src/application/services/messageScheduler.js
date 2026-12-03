const {
    getDueScheduledMessages,
    updateScheduledMessageNextTime,
    recordRecurringMessageId,
    forgetRecurringMessageId,
    deleteScheduledMessage
} = require('../../infrastructure/storage/storedMessageStore.js');

class MessageScheduler {
    constructor(bot) {
        this.bot = bot;
        this.intervalId = null;
        this.checkInterval = 30 * 1000; // Check every 30 seconds
    }

    start() {
        if (this.intervalId) {
            console.log('⚠️ Message scheduler is already running');
            return;
        }

        console.log('✅ Message scheduler started');
        this.intervalId = setInterval(() => this.checkAndSendMessages(), this.checkInterval);
        
        // Also run immediately on start
        this.checkAndSendMessages();
    }

    stop() {
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
            console.log('✅ Message scheduler stopped');
        }
    }

    async checkAndSendMessages() {
        try {
            const dueMessages = await getDueScheduledMessages();
            
            if (dueMessages.length === 0) {
                return;
            }

            console.log(`📬 Found ${dueMessages.length} scheduled message(s) to send`);

            for (const msgData of dueMessages) {
                try {
                    const messageType = msgData.messageType || 'text';
                    
                    // Send based on message type
                    const replyMarkup = msgData.replyMarkup || undefined;
                    let sent;
                    if (messageType === 'photo' || messageType === 'photo_with_caption') {
                        // Send photo from buffer with optional caption
                        const photoBuffer = Buffer.from(msgData.photo.buffer, 'base64');
                        sent = await this.bot.sendPhoto(msgData.chatId, photoBuffer, {
                            caption: msgData.messageContent || undefined,
                            reply_markup: replyMarkup
                        });
                    } else {
                        // Send text message
                        sent = await this.bot.sendMessage(msgData.chatId, msgData.messageContent, replyMarkup ? { reply_markup: replyMarkup } : undefined);
                    }
                    
                    console.log(`✅ Sent scheduled message (${messageType}): "${msgData.commandName}" to chat ${msgData.chatId}`);
                    
                    await recordRecurringMessageId(msgData.chatId, sent?.message_id);

                    // Update next send time (repeat the message)
                    await updateScheduledMessageNextTime(msgData.key, msgData.intervalMs, sent?.message_id);

                    // Remove the previous occurrence so only the latest one stays in the chat
                    if (msgData.lastMessageId && sent?.message_id) {
                        await this.bot.deleteMessage(msgData.chatId, msgData.lastMessageId).catch(() => {});
                        await forgetRecurringMessageId(msgData.chatId, msgData.lastMessageId);
                    }
                    console.log(`🔄 Next send in ${msgData.intervalMs / 1000}s`);
                } catch (error) {
                    console.error(`Failed to send scheduled message "${msgData.commandName}":`, error.message);
                    
                    // If the message is too old (more than 7 days overdue), delete it
                    if (Date.now() - msgData.nextSendTime > 7 * 24 * 60 * 60 * 1000) {
                        console.log(`🗑️ Deleting overdue scheduled message: "${msgData.commandName}"`);
                        await deleteScheduledMessage(msgData.key);
                    }
                }
            }
        } catch (error) {
            console.error('Failed to check and send scheduled messages:', error);
        }
    }
}

module.exports = { MessageScheduler };

