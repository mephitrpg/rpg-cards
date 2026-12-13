const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('generator/js/ui.js', 'utf8');
const code = source.slice(source.indexOf('async function dropbox_refresh_token('), source.indexOf('function dropbox_handle_expired_token('));
function setup(fetch, initial = { access_token: 'old', refresh_token: 'refresh' }) {
    let stored = initial;
    const context = vm.createContext({
        fetch, URLSearchParams, app_settings: { dropbox_app_key: 'app-key' },
        DROPBOX_TOKEN_KEY: 'token', dropbox_refresh_promise: null,
        dropbox_token: () => stored,
        dropbox_is_connected: () => !!stored?.access_token,
        localStorage: { setItem: (_, value) => { stored = JSON.parse(value); } }
    });
    vm.runInContext(code, context);
    return { api: context.dropbox_api, token: () => stored };
}
const response = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body), json: async () => body });

test('concurrent expired requests share one refresh and retry with the new token', async () => {
    let refreshes = 0;
    const authorizations = [];
    const app = setup(async (url, options) => {
        if (url.endsWith('/oauth2/token')) {
            refreshes++;
            assert.equal(options.body.get('grant_type'), 'refresh_token');
            assert.equal(options.body.get('refresh_token'), 'refresh');
            assert.equal(options.body.get('client_id'), 'app-key');
            return response(200, { access_token: 'new', expires_in: 14400 });
        }
        authorizations.push(options.headers.Authorization);
        return options.headers.Authorization === 'Bearer old' ? response(401, { error_summary: 'expired_access_token/...' }) : response(200, {});
    });
    await Promise.all([app.api('files/list_folder', {}), app.api('files/upload', { meta: {}, contents: 'data' }, true)]);
    assert.equal(refreshes, 1);
    assert.equal(authorizations.filter(value => value === 'Bearer new').length, 2);
    assert.equal(app.token().refresh_token, 'refresh');
});

test('missing or rejected refresh token requests reconnection', async () => {
    for (const token of [{ access_token: 'old' }, { access_token: 'old', refresh_token: 'refresh' }]) {
        const app = setup(async url => url.endsWith('/oauth2/token') ? response(400, { error: 'invalid_grant' }) : response(401, { error_summary: 'expired_access_token/...' }), token);
        await assert.rejects(app.api('files/list_folder', {}), error => error.dropboxTokenExpired === true);
    }
});

test('network and other API errors do not request reconnection', async () => {
    const app = setup(async url => {
        if (url.endsWith('/oauth2/token')) throw new Error('network error');
        return response(401, { error_summary: 'expired_access_token/...' });
    });
    await assert.rejects(app.api('files/list_folder', {}), error => !error.dropboxTokenExpired && error.message === 'network error');
    const other = setup(async () => response(403, { error_summary: 'missing_scope/...' }));
    await assert.rejects(other.api('files/list_folder', {}), error => !error.dropboxTokenExpired);
});

test('an expired retry does not refresh repeatedly', async () => {
    let refreshes = 0;
    const app = setup(async url => {
        if (url.endsWith('/oauth2/token')) { refreshes++; return response(200, { access_token: 'new' }); }
        return response(401, { error_summary: 'expired_access_token/...' });
    });
    await assert.rejects(app.api('files/list_folder', {}), error => error.dropboxTokenExpired === true);
    assert.equal(refreshes, 1);
});

test('invalid access tokens are refreshed during upload, or request reconnection when refresh is unavailable', async () => {
    let refreshes = 0;
    const app = setup(async (url, options) => {
        if (url.endsWith('/oauth2/token')) { refreshes++; return response(200, { access_token: 'new' }); }
        return options.headers.Authorization === 'Bearer old'
            ? response(401, { error_summary: 'invalid_access_token/...' })
            : response(200, {});
    });
    await app.api('files/upload', { meta: {}, contents: 'data' }, true);
    assert.equal(refreshes, 1);

    const disconnected = setup(async () => response(401, { error_summary: 'invalid_access_token/...' }), { access_token: 'old' });
    await assert.rejects(disconnected.api('files/upload', { meta: {}, contents: 'data' }, true), error => error.dropboxTokenExpired === true);
});
