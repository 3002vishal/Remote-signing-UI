const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:8080';

// The PIN and document must only be sent to the companion on this computer.
export const getBridgeUrl = () => {
    const url = new URL(process.env.REACT_APP_TOKEN_BRIDGE_URL || DEFAULT_BRIDGE_URL);
    if (!['http:', 'https:'].includes(url.protocol)
        || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
        || url.username || url.password || url.search || url.hash) {
        throw new Error('The signing application address must use localhost or a loopback IP address.');
    }
    return url.href.replace(/\/$/, '');
};

const bridgeRequest = async (path, options = {}, timeoutMs = 30000, readResponse = (response) => response.json()) => {
    const controller = new AbortController();
    const signal = options.signal;
    const abort = () => controller.abort();
    if (signal?.aborted) controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    let timedOut = false;
    const timeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
    }, timeoutMs);

    try {
        const response = await fetch(`${getBridgeUrl()}${path}`, {
            ...options,
            mode: 'cors',
            credentials: 'omit',
            cache: 'no-store',
            headers: { ...options.headers, 'X-Bridge-Request': 'token-signing' },
            signal: controller.signal,
        });
        if (!response.ok) {
            const details = await response.json().catch(() => ({}));
            throw new Error(details.error || `The signing application returned an error (${response.status}).`);
        }
        return await readResponse(response);
    } catch (error) {
        if (timedOut) {
            throw new Error('The local signing application did not respond in time. Check the token and try again.');
        }
        if (error.name === 'AbortError') throw error;
        if (error instanceof TypeError) {
            throw new Error('Cannot connect to the local signing application. Start the Java bridge, check its address, and allow this website to access apps on this device if your browser asks.');
        }
        throw error;
    } finally {
        clearTimeout(timeout);
        signal?.removeEventListener('abort', abort);
    }
};

export const discoverTokens = async (signal) => {
    await bridgeRequest('/api/token-signing/health', { signal });
    const data = await bridgeRequest('/api/token-signing/tokens', { signal });
    if (!Array.isArray(data.tokens)) throw new Error('The signing application returned an invalid token list.');
    return data.tokens;
};

export const openTokenSession = async (tokenId, pin, signal) => {
    return bridgeRequest('/api/token-signing/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tokenId, pin }),
        signal,
    }, 60000);
};

export const closeTokenSession = async (sessionId) => {
    if (!sessionId) return;
    await bridgeRequest('/api/token-signing/sessions/current', {
        method: 'DELETE',
        headers: { 'X-Bridge-Session': sessionId },
        keepalive: true,
    }, 10000, () => undefined);
};

export const signPdfWithToken = async (pdfFile, sigBox, alias, sessionId, signal) => {
    const form = new FormData();
    form.append('pdfDocument', pdfFile);
    form.append('alias', alias);
    form.append('pageNumber', sigBox.page - 1);
    ['percentX', 'percentY', 'percentWidth', 'percentHeight'].forEach((name) => {
        form.append(name, sigBox[name]);
    });
    return bridgeRequest('/api/token-signing/sign', {
        method: 'POST',
        headers: { 'X-Bridge-Session': sessionId },
        body: form,
        signal,
    }, 120000, async (response) => {
        if (!response.headers.get('Content-Type')?.toLowerCase().startsWith('application/pdf')) {
            throw new Error('The signing application did not return a PDF. Unlock the token and try again.');
        }
        const pdf = await response.blob();
        if (!pdf.size) throw new Error('The signing application returned an empty PDF.');
        return pdf;
    });
};
