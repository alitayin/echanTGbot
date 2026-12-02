import { describe, expect, it } from 'vitest';

import { detectNonEnglish } from '../../../src/domain/utils/languageDetect.js';

describe('detectNonEnglish', () => {
    it('ignores URLs next to English text', () => {
        const text = 'Another 45 gifts, now with the seamless gift claiming update\n\nhttps://egift.cash/mecha/#1.96._IWn2e9NY7Ss9Lw74eJVew.mecha.AQRrELNYAwAEAS0';
        expect(detectNonEnglish({ text }).shouldCheckWithApi).toBe(false);
    });

    it('still flags non-English text with a URL', () => {
        const text = 'Dies ist ein langer deutscher Satz über etwas ganz anderes https://example.com';
        expect(detectNonEnglish({ text }).shouldCheckWithApi).toBe(true);
    });
});
