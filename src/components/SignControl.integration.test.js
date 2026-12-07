import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import SignControl from './SignControl';
import { closeTokenSession, discoverTokens, openTokenSession, signPdfWithToken } from '../services/tokenBridge';

jest.mock('../services/tokenBridge', () => ({
    closeTokenSession: jest.fn(),
    discoverTokens: jest.fn(),
    openTokenSession: jest.fn(),
    signPdfWithToken: jest.fn(),
}));

const file = new File(['%PDF-1.7\noriginal'], 'contract.pdf', { type: 'application/pdf' });
const placement = { page: 2, percentX: 0.1, percentY: 0.2, percentWidth: 0.3, percentHeight: 0.15 };
const session = {
    sessionId: 'secret-session',
    certificates: [{
        alias: 'signing-key',
        commonName: 'Certificate Owner',
        subject: 'CN=Certificate Owner',
        issuer: 'CN=Test Issuer',
        notBefore: '2025-01-01T00:00:00Z',
        notAfter: '2030-01-01T00:00:00Z',
        valid: true,
    }],
};
const signedPdf = new Blob(['%PDF-1.7\nsigned'], { type: 'application/pdf' });
const originalFetch = global.fetch;
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;
let container;
let root;

const render = async (pdfFile = file, sigBox = placement) => {
    await act(async () => {
        root.render(<SignControl pdfFile={pdfFile} sigBox={sigBox} onClose={jest.fn()} />);
    });
};

const button = (text) => [...container.querySelectorAll('button')].find((item) => item.textContent === text);
const click = async (element) => {
    expect(element).toBeDefined();
    await act(async () => element.dispatchEvent(new MouseEvent('click', { bubbles: true })));
};
const fillPin = (value) => {
    const input = container.querySelector('#token-pin');
    act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return input;
};
const submitPin = async () => {
    await act(async () => {
        container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
};

beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    discoverTokens.mockResolvedValue([{ id: 'local-token', label: 'USB signing token', serialNumber: '1234', vendorName: 'Test Vendor' }]);
    openTokenSession.mockResolvedValue(session);
    closeTokenSession.mockResolvedValue(undefined);
    signPdfWithToken.mockResolvedValue(signedPdf);
    global.fetch = jest.fn();
    URL.createObjectURL = jest.fn(() => 'blob:verified-signed-pdf');
    URL.revokeObjectURL = jest.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
    global.fetch = originalFetch;
    if (originalCreateObjectURL) URL.createObjectURL = originalCreateObjectURL;
    else delete URL.createObjectURL;
    if (originalRevokeObjectURL) URL.revokeObjectURL = originalRevokeObjectURL;
    else delete URL.revokeObjectURL;
    delete global.IS_REACT_ACT_ENVIRONMENT;
});

test('selects a token, clears submitted PIN, confirms certificate and downloads the signed PDF without calling the mobile API', async () => {
    let finishLogin;
    openTokenSession.mockImplementation(() => new Promise((resolve) => { finishLogin = resolve; }));
    await render();
    await click(button('Sign with Token'));

    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(discoverTokens).toHaveBeenCalledTimes(1);
    expect(container.querySelector('#connected-token').value).toBe('local-token');
    const pinInput = fillPin('123456');
    await submitPin();
    expect(openTokenSession).toHaveBeenCalledWith('local-token', '123456', expect.any(AbortSignal));
    expect(pinInput.value).toBe('');
    expect(pinInput.disabled).toBe(true);

    await act(async () => finishLogin(session));
    expect(container.querySelector('#signing-certificate').value).toBe('signing-key');
    expect(container.textContent).toContain('Certificate Owner');
    expect(container.textContent).toContain('Test Issuer');
    expect(signPdfWithToken).not.toHaveBeenCalled();
    await click(button('Sign PDF'));

    expect(signPdfWithToken).toHaveBeenCalledWith(file, placement, 'signing-key', 'secret-session', expect.any(AbortSignal));
    expect(URL.createObjectURL).toHaveBeenCalledWith(signedPdf);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    const download = container.querySelector('a[download]');
    expect(download.getAttribute('href')).toBe('blob:verified-signed-pdf');
    expect(download.getAttribute('download')).toBe('contract_signed.pdf');
    expect(closeTokenSession).toHaveBeenCalledWith('secret-session');
    expect(global.fetch).not.toHaveBeenCalled();

    await click(button('Sign Again'));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:verified-signed-pdf');
});

test('cancelling after unlock logs out and does not sign the PDF', async () => {
    await render();
    await click(button('Sign with Token'));
    fillPin('123456');
    await submitPin();
    await click(button('Cancel'));

    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(closeTokenSession).toHaveBeenCalledWith('secret-session');
    expect(signPdfWithToken).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
});

test('cancelling during unlock receives and closes the late session without displaying stale UI', async () => {
    let finishLogin;
    openTokenSession.mockImplementation(() => new Promise((resolve) => { finishLogin = resolve; }));
    await render();
    await click(button('Sign with Token'));
    fillPin('123456');
    await submitPin();
    const loginSignal = openTokenSession.mock.calls[0][2];
    await click(button('Cancel'));
    expect(loginSignal.aborted).toBe(false);
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    await act(async () => finishLogin(session));
    expect(closeTokenSession).toHaveBeenCalledWith('secret-session');
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(signPdfWithToken).not.toHaveBeenCalled();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
});

test.each([
    ['missing PDF', null, placement, 'Upload a PDF first.'],
    ['missing placement', file, null, 'choose a signature box'],
])('rejects %s before discovering tokens', async (_case, pdfFile, sigBox, expectedMessage) => {
    await render(pdfFile, sigBox);
    await click(button('Sign with Token'));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector('[role="alert"]').textContent).toContain(expectedMessage);
    expect(discoverTokens).not.toHaveBeenCalled();
    expect(openTokenSession).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
});

test('changing the PDF cancels an in-flight signature and discards its late result', async () => {
    let finishSigning;
    signPdfWithToken.mockImplementation(() => new Promise((resolve) => { finishSigning = resolve; }));
    await render();
    await click(button('Sign with Token'));
    fillPin('123456');
    await submitPin();
    await click(button('Sign PDF'));
    const signSignal = signPdfWithToken.mock.calls[0][4];
    await render(new File(['%PDF-1.7\ndifferent'], 'different.pdf', { type: 'application/pdf' }));
    expect(signSignal.aborted).toBe(true);
    expect(closeTokenSession).toHaveBeenCalledWith('secret-session');
    await act(async () => finishSigning(signedPdf));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(container.querySelector('a[download]')).toBeNull();
});
