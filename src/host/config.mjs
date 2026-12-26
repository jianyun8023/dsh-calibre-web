import z from '@deepseek-ai/schemastery';
import { DEFAULT_RULE_OPTIONS } from '../domain/quality.mjs';

const level = z.union(['delete', 'fix', 'review', 'off']);
const list = (key) => z.array(z.string()).default([...DEFAULT_RULE_OPTIONS[key]]);

// Every field is volatile so the settings page can change it while DSH runs.
export const Config = z.object({
  baseUrl: z.string().default('').description('Calibre Content Server base URL').volatile(),
  libraryId: z.string().default('library').description('Calibre library id').volatile(),
  username: z.string().default('').description('Calibre account; empty for an anonymous server').volatile(),
  passwordRef: z.string().role('credential-ref').default('CALIBRE_PASSWORD').description('Credential name holding the account password').volatile(),
  allowPlainBasic: z.boolean().default(false).description('Allow HTTP Basic login over plain HTTP to a non-loopback server').volatile(),
  allowWrites: z.boolean().default(false).description('Allow confirmed fix cards to write to Calibre').volatile(),
  allowDeletes: z.boolean().default(false).description('Allow confirmed decision cards to move books to Calibre\'s trash').volatile(),
  catalogLookup: z.boolean().default(true).description('Let the agent look books up on Douban (sends title, author or ISBN to douban.com)').volatile(),
  rules: z.object({
    levels: z.dict(level).default({}),
    languages: list('languages'),
    spamKeywords: list('spamKeywords'),
    spamNames: list('spamNames'),
    badPublishers: list('badPublishers'),
    sourceSiteTags: list('sourceSiteTags'),
    adultTags: list('adultTags'),
    japanesePublishers: list('japanesePublishers'),
    japaneseAuthors: list('japaneseAuthors'),
  }).default({}).description('Quality rule levels and word lists').volatile(),
});
