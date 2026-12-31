// Connection state of the Host plugin: the configured Calibre client and the
// rule set. Settings edit volatile fields while the plugin runs, so
// `refresh()` rebuilds the client when a connection field changes.
import { createCalibreClient } from './calibre-client.mjs';
import { createRules } from '../domain/quality.mjs';
import { CREDENTIAL_REF, parseBaseUrl } from '../shared/library.mjs';

/** Read one field whether it arrived as a volatile reference or a plain value. */
export const readField = (config, key) => {
  const field = config?.[key];
  return field && typeof field === 'object' && typeof field.get === 'function' ? field.get() : field;
};

export function createRuntime(ctx, config, { env = process.env, logger = console } = {}) {
  let connection = null;   // { fingerprint, client, error }
  let queue = Promise.resolve();
  let rulesCache = { key: undefined, rules: undefined };

  function settings() {
    const baseUrl = readField(config, 'baseUrl') || env.CALIBRE_BASE_URL || '';
    return {
      baseUrl,
      base: baseUrl ? parseBaseUrl(baseUrl) : null,
      libraryId: readField(config, 'libraryId') || 'library',
      username: readField(config, 'username') || '',
      passwordRef: readField(config, 'passwordRef') || 'CALIBRE_PASSWORD',
    };
  }

  async function password(ref) {
    if (!CREDENTIAL_REF.test(ref)) return undefined;
    const credentials = typeof ctx.get === 'function' ? ctx.get('credentials') : undefined;
    if (credentials) {
      const hit = await credentials.resolve(ref);
      return hit?.value || undefined;
    }
    return env[ref] || undefined;
  }

  function rebuild() {
    const s = settings();
    const fingerprint = JSON.stringify([s.baseUrl, s.username, s.passwordRef]);
    if (connection?.fingerprint === fingerprint) return;
    if (!s.baseUrl) { connection = { fingerprint, error: 'not_configured' }; return; }
    if (!s.base) { connection = { fingerprint, error: 'invalid_base_url' }; return; }
    const client = createCalibreClient({ base: s.base, username: s.username, password: () => password(s.passwordRef),
      allowPlainBasic: () => readField(config, 'allowPlainBasic') === true });
    connection = { fingerprint, client, error: null };
    logger.info('[Calibre] Connected to the configured Content Server');
  }

  const runtime = {
    /** Apply the current configuration; changes are serialized. */
    refresh() {
      queue = queue.then(rebuild, rebuild).catch(e => logger.error('[Calibre] ' + e.message));
      return queue;
    },
    /** Status shared with the settings page and tools; never includes secrets. */
    status() {
      const s = settings();
      return {
        configured: Boolean(connection?.client),
        error: connection?.error ?? null,
        libraryId: s.libraryId,
        account: s.username ? 'password' : 'anonymous',
        authScheme: connection?.client?.authScheme ?? 'none',
        allowWrites: runtime.allowWrites(),
        allowDeletes: runtime.allowDeletes(),
      };
    },
    libraryId: () => settings().libraryId,
    allowWrites: () => readField(config, 'allowWrites') === true,
    allowDeletes: () => readField(config, 'allowDeletes') === true,
    /** The current client; throws while the connection is not configured. */
    client() {
      if (!connection?.client) throw Object.assign(new Error('Calibre is not configured'), { code: connection?.error ?? 'not_configured' });
      return connection.client;
    },
    /** The rule set for the current rule settings, rebuilt only when they change. */
    rules() {
      const options = readField(config, 'rules') ?? {};
      const key = JSON.stringify(options);
      if (rulesCache.key !== key) rulesCache = { key, rules: createRules(options) };
      return rulesCache.rules;
    },
    async close() {
      await queue;
      connection = null;
    },
  };
  return runtime;
}
