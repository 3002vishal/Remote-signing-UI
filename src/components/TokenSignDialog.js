import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, KeyRound, Loader2, RefreshCw, X } from 'lucide-react';
import { closeTokenSession, discoverTokens, openTokenSession, signPdfWithToken } from '../services/tokenBridge';

const formatDate = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleDateString();
};

const TokenSignDialog = ({ pdfFile, sigBox, onClose, onSigned }) => {
    const [stage, setStage] = useState('scanning');
    const [tokens, setTokens] = useState([]);
    const [tokenId, setTokenId] = useState('');
    const [pin, setPin] = useState('');
    const [certificates, setCertificates] = useState([]);
    const [alias, setAlias] = useState('');
    const [error, setError] = useState('');
    const mounted = useRef(false);
    const unlocking = useRef(false);
    const request = useRef(null);
    const session = useRef(null);
    const dialog = useRef(null);
    const busy = ['scanning', 'logging-in', 'signing'].includes(stage);
    const certificate = certificates.find((item) => item.alias === alias);

    const releaseSession = useCallback(() => {
        const previous = session.current;
        session.current = null;
        return closeTokenSession(previous).catch(() => {});
    }, []);

    const beginRequest = () => {
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        return controller;
    };

    const scan = useCallback(async () => {
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        setStage('scanning');
        setError('');
        setPin('');
        setCertificates([]);
        setAlias('');
        await releaseSession();
        try {
            const connected = await discoverTokens(controller.signal);
            if (!mounted.current || controller.signal.aborted) return;
            setTokens(connected);
            setTokenId(connected[0]?.id || '');
            setStage('token');
        } catch (failure) {
            if (!mounted.current || controller.signal.aborted) return;
            setTokens([]);
            setTokenId('');
            setStage('token');
            setError(failure.message);
        }
    }, [releaseSession]);

    useEffect(() => {
        mounted.current = true;
        const previousFocus = document.activeElement;
        dialog.current?.focus();
        scan();
        return () => {
            mounted.current = false;
            // Receive an in-flight login's session ID so it can be logged out on close.
            // The bridge client still bounds login with its request timeout.
            if (!unlocking.current) request.current?.abort();
            releaseSession();
            previousFocus?.focus();
        };
    }, [scan, releaseSession]);

    const unlock = async (event) => {
        event.preventDefault();
        if (!tokenId || !pin || busy) return;
        const submittedPin = pin;
        setPin('');
        setError('');
        setStage('logging-in');
        const controller = beginRequest();
        unlocking.current = true;
        try {
            const result = await openTokenSession(tokenId, submittedPin, controller.signal);
            if (!mounted.current || controller.signal.aborted) {
                closeTokenSession(result.sessionId).catch(() => {});
                return;
            }
            session.current = result.sessionId;
            if (!result.sessionId || !Array.isArray(result.certificates)) {
                await releaseSession();
                throw new Error('The signing application returned an invalid certificate list.');
            }
            setCertificates(result.certificates);
            setAlias(result.certificates.find((item) => item.valid)?.alias || '');
            setStage('certificate');
            if (!result.certificates.some((item) => item.valid)) {
                setError('This token has no valid signing certificate. Choose another token or update its certificate.');
            }
        } catch (failure) {
            if (!mounted.current || controller.signal.aborted) return;
            setStage('token');
            setError(failure.message);
        } finally {
            unlocking.current = false;
        }
    };

    const sign = async () => {
        if (!certificate?.valid || !session.current || busy) return;
        setStage('signing');
        setError('');
        const controller = beginRequest();
        try {
            const pdf = await signPdfWithToken(pdfFile, sigBox, alias, session.current, controller.signal);
            if (!mounted.current || controller.signal.aborted) return;
            onSigned(pdf);
        } catch (failure) {
            if (!mounted.current || controller.signal.aborted) return;
            await releaseSession();
            if (!mounted.current) return;
            setStage('token');
            setCertificates([]);
            setAlias('');
            setError(`${failure.message} Unlock the token again to retry.`);
        }
    };

    const onKeyDown = (event) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
        }
        if (event.key !== 'Tab') return;
        const focusable = [...dialog.current.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]')];
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
            event.preventDefault();
            last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="token-sign-title" tabIndex={-1} onKeyDown={onKeyDown} className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl bg-white shadow-xl outline-none">
                <div className="flex items-center justify-between border-b p-5">
                    <h2 id="token-sign-title" className="flex items-center text-lg font-bold text-gray-900"><KeyRound size={20} className="mr-2 text-indigo-600" />Sign with Token</h2>
                    <button type="button" aria-label="Close token signing" onClick={onClose} className="rounded p-1 text-gray-500 hover:bg-gray-100"><X size={20} /></button>
                </div>
                <div className="space-y-4 p-5">
                    <div className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
                        <p className="break-all font-medium">{pdfFile.name}</p>
                        <p>Signature on page {sigBox.page}</p>
                    </div>
                    {error && <div role="alert" className="flex items-start rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700"><AlertCircle size={18} className="mr-2 mt-0.5 shrink-0" /><span>{error}</span></div>}
                    {busy && <p role="status" className="flex items-center text-sm text-indigo-700"><Loader2 size={18} className="mr-2 animate-spin" />{stage === 'scanning' ? 'Looking for connected tokens...' : stage === 'logging-in' ? 'Unlocking token...' : 'Signing PDF. Keep your token connected...'}</p>}
                    {(stage === 'token' || stage === 'scanning' || stage === 'logging-in') && (
                        <form onSubmit={unlock} className="space-y-4">
                            <div>
                                <div className="mb-2 flex items-center justify-between">
                                    <label htmlFor="connected-token" className="text-sm font-semibold text-gray-800">Connected token</label>
                                    <button type="button" onClick={scan} disabled={busy} className="flex items-center text-sm font-medium text-indigo-600 disabled:text-gray-400"><RefreshCw size={14} className="mr-1" />Refresh</button>
                                </div>
                                <select id="connected-token" value={tokenId} onChange={(event) => { setTokenId(event.target.value); setPin(''); setError(''); }} disabled={busy || !tokens.length} className="w-full rounded-lg border border-gray-300 p-2 text-sm disabled:bg-gray-50">
                                    {!tokens.length && <option value="">No connected tokens</option>}
                                    {tokens.map((token) => <option key={token.id} value={token.id}>{token.label || 'USB token'} — {token.vendorName || token.manufacturer || token.model}{token.serialNumber ? ` (${token.serialNumber})` : ''}</option>)}
                                </select>
                                {!busy && !tokens.length && !error && <p className="mt-2 text-xs text-gray-600">Connect your token, install its supported vendor driver, then click Refresh.</p>}
                            </div>
                            <div>
                                <label htmlFor="token-pin" className="mb-2 block text-sm font-semibold text-gray-800">Token PIN</label>
                                <input id="token-pin" type="password" value={pin} onChange={(event) => setPin(event.target.value)} autoComplete="off" spellCheck={false} disabled={busy || !tokenId} required className="w-full rounded-lg border border-gray-300 p-2 text-sm disabled:bg-gray-50" />
                                <p className="mt-2 text-xs text-gray-500">Your PIN goes only to the signing application on this computer and is cleared from this form after submission.</p>
                            </div>
                            <button type="submit" disabled={busy || !tokenId || !pin} className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 font-medium text-white hover:bg-indigo-700 disabled:bg-gray-300">Unlock and View Certificates</button>
                        </form>
                    )}
                    {(stage === 'certificate' || stage === 'signing') && (
                        <div className="space-y-4">
                            <div>
                                <label htmlFor="signing-certificate" className="mb-2 block text-sm font-semibold text-gray-800">Signing certificate</label>
                                <select id="signing-certificate" value={alias} onChange={(event) => setAlias(event.target.value)} disabled={busy} className="w-full rounded-lg border border-gray-300 p-2 text-sm">
                                    {!alias && <option value="">Choose a valid signing certificate</option>}
                                    {certificates.map((item) => <option key={item.alias} value={item.alias} disabled={!item.valid}>{item.commonName || item.subject} — {item.valid ? `expires ${formatDate(item.notAfter)}` : item.reason || 'Unavailable for signing'}</option>)}
                                </select>
                            </div>
                            {certificate && <dl className="space-y-2 rounded-lg border border-gray-200 p-3 text-sm">
                                <div><dt className="text-xs font-semibold text-gray-500">SIGNER</dt><dd className="break-words text-gray-900">{certificate.commonName || certificate.subject}</dd></div>
                                <div><dt className="text-xs font-semibold text-gray-500">ISSUED BY</dt><dd className="break-words text-gray-700">{certificate.issuer}</dd></div>
                                <div><dt className="text-xs font-semibold text-gray-500">VALIDITY</dt><dd className="text-gray-700">{formatDate(certificate.notBefore)} – {formatDate(certificate.notAfter)}</dd></div>
                            </dl>}
                            <p className="text-xs text-gray-500">The visible signature uses the identity in your selected certificate.</p>
                            <button type="button" onClick={sign} disabled={busy || !certificate?.valid} className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 font-medium text-white hover:bg-indigo-700 disabled:bg-gray-300">Sign PDF</button>
                            <button type="button" onClick={scan} disabled={busy} className="w-full text-sm font-medium text-indigo-600 disabled:text-gray-400">Choose Another Token</button>
                        </div>
                    )}
                    <button type="button" onClick={onClose} className="w-full rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">Cancel</button>
                </div>
            </div>
        </div>
    );
};

export default TokenSignDialog;
