const EchanApiClient = require('./echanApi.js');
const { API_KEY, API_ENDPOINT, TARGET_GROUP_IDS } = require('../../../config/config.js');
const { stripUrls } = require('../../domain/utils/text.js');
const { recordTranslationLink } = require('../storage/translationLinkStore.js');

const ALREADY_ENGLISH = 'ALREADY_ENGLISH';
const client = new EchanApiClient(API_KEY, API_ENDPOINT);

async function translateText(text, targetLanguage, userId, { skipIfEnglish = false } = {}) {
  const language = String(targetLanguage || 'English').trim() || 'English';
  const query = String(text || '').trim();
  if (!query) return '';

  const skipRule = skipIfEnglish
    ? ` If the text is already in ${language}, output exactly ${ALREADY_ENGLISH} and nothing else.`
    : '';
  const translationQuery = `Translate the following text to ${language}. ${language} may be a natural, constructed, fictional, or playful language (e.g. Klingon, Elvish/Sindarin/Quenya, Dothraki, Esperanto, Pig Latin, Finglish); always make your best attempt and never refuse or suggest other resources. Output only the translation.${skipRule}\n\n${query}`;
  const data = await client.sendTextRequest(translationQuery, userId, '');
  return String(data?.answer || '').trim();
}

async function translateToEnglishIfTargetGroup(msg, bot) {
  if (!TARGET_GROUP_IDS.includes(String(msg.chat.id))) {
    return false;
  }

  
  // Strip URLs and ignore if nothing meaningful is left
  const raw = (msg.text || msg.caption || '').trim();
  const stripped = stripUrls(raw);
  if (!stripped || stripped.length < 5) {
    return false;
  }


  try {
    const translatedText = await translateText(stripped, 'English', msg.from.id, { skipIfEnglish: true });
    if (!translatedText || translatedText.toUpperCase().replace(/[^A-Z_]/g, '') === ALREADY_ENGLISH) {
      return false;
    }
    const sent = await bot.sendMessage(msg.chat.id, `🔄 Translation: ${translatedText}`, {
      reply_to_message_id: msg.message_id,
    });
    await recordTranslationLink(msg.chat.id, msg.message_id, sent?.message_id);
    return true;
  } catch (error) {
    console.error('Translation request failed:', error.message || error);
    return false;
  }
}

module.exports = {
  translateText,
  translateToEnglishIfTargetGroup,
};
