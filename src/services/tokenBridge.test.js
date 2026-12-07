import { closeTokenSession, discoverTokens, getBridgeUrl, openTokenSession, signPdfWithToken } from './tokenBridge';

const originalBridgeUrl = process.env.REACT_APP_TOKEN_BRIDGE_URL;
const jsonResponse = (data, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
});

beforeEach(() => {
    delete process.env.REACT_APP_TOKEN_BRIDGE_URL;
    global.fetch = jest.fn();
});

afterEach(() => {
    if (originalBridgeUrl === undefined) delete process.env.REACT_APP_TOKEN_BRIDGE_URL;
    else process.env.REACT_APP_TOKEN_BRIDGE_URL = originalBridgeUrl;
    jest.restoreAllMocks();
});

test.each([
    'https://remote.example.com',
    'http://127.0.0.1.evil.example',
    'http://user:password@localhost:8080',
    'file:///local-file',
])('rejects a bridge address that could expose the PIN: %s', (address) => {
    process.env.REACT_APP_TOKEN_BRIDGE_URL = address;
    expect(() => getBridgeUrl()).toThrow('must use localhost or a loopback IP address');
});

test('sends the PIN to the loopback companion with the browser request guard', async () => {
    global.fetch.mockResolvedValue(jsonResponse({ sessionId: 'session-id', certificates: [] }));
    await openTokenSession('token-id', '123456');

    expect(global.fetch).toHaveBeenCalledWith('http://127.0.0.1:8080/api/token-signing/sessions', expect.objectContaining({
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'X-Bridge-Request': 'token-signing' },
        body: JSON.stringify({ tokenId: 'token-id', pin: '123456' }),
    }));
});

test('discovery reports bridge errors and does not continue to scan', async () => {
    global.fetch.mockResolvedValue(jsonResponse({ error: 'Website origin is not allowed.' }, 403));
    await expect(discoverTokens()).rejects.toThrow('Website origin is not allowed.');
    expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('uploads the original PDF with zero-based page and selected certificate, then returns binary PDF', async () => {
    const file = new File(['%PDF-1.7\noriginal'], 'example.pdf', { type: 'application/pdf' });
    const signedPdf = new Blob(['%PDF-1.7\nsigned'], { type: 'application/pdf' });
    global.fetch.mockResolvedValue({ ok: true, headers: { get: () => 'application/pdf' }, blob: async () => signedPdf });

    const result = await signPdfWithToken(file, { page: 2, percentX: 0.1, percentY: 0.2, percentWidth: 0.3, percentHeight: 0.1 }, 'signing-key', 'secret-session');
    const [address, options] = global.fetch.mock.calls[0];
    expect(address).toBe('http://127.0.0.1:8080/api/token-signing/sign');
    expect(options.headers).toEqual({ 'X-Bridge-Session': 'secret-session', 'X-Bridge-Request': 'token-signing' });
    expect(options.body.get('pdfDocument')).toBe(file);
    expect(options.body.get('alias')).toBe('signing-key');
    expect(options.body.get('pageNumber')).toBe('1');
    expect(options.body.get('percentY')).toBe('0.2');
    expect(result).toBe(signedPdf);
});

test('does not present a JSON or empty response as a signed PDF', async () => {
    const file = new File(['%PDF-1.7'], 'example.pdf', { type: 'application/pdf' });
    global.fetch.mockResolvedValue({ ok: true, headers: { get: () => 'application/json' } });
    await expect(signPdfWithToken(file, { page: 1 }, 'key', 'session')).rejects.toThrow('did not return a PDF');
    global.fetch.mockResolvedValue({ ok: true, headers: { get: () => 'application/pdf' }, blob: async () => new Blob([]) });
    await expect(signPdfWithToken(file, { page: 1 }, 'key', 'session')).rejects.toThrow('empty PDF');
});

test('cancelling propagates to the request while its PDF body is still downloading', async () => {
    const controller = new AbortController();
    global.fetch.mockImplementation(async (_address, options) => ({
        ok: true,
        headers: { get: () => 'application/pdf' },
        blob: () => new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    }));
    const pending = signPdfWithToken(new File(['%PDF-1.7'], 'example.pdf'), { page: 1 }, 'key', 'session', controller.signal);
    await Promise.resolve();
    await Promise.resolve();
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
});

test('logout sends the session guard and accepts an empty success response', async () => {
    global.fetch.mockResolvedValue({ ok: true, status: 204 });
    await closeTokenSession('session-id');
    expect(global.fetch).toHaveBeenCalledWith('http://127.0.0.1:8080/api/token-signing/sessions/current', expect.objectContaining({
        method: 'DELETE',
        headers: { 'X-Bridge-Session': 'session-id', 'X-Bridge-Request': 'token-signing' },
    }));
});
