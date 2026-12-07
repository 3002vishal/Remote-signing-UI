import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, Smartphone, KeyRound, CheckCircle, Loader2, AlertCircle } from 'lucide-react';
import TokenSignDialog from './TokenSignDialog';

const MAX_PDF_BYTES = 20 * 1024 * 1024;

const SignControl = ({ pdfFile, sigBox, onClose }) => {
    const [userHandle, setUserHandle] = useState('balaji@cdac.in');
    const [signerName, setSignerName] = useState('Dr. R Balaji');
    const [status, setStatus] = useState('idle');
    const [errorMessage, setErrorMessage] = useState('');
    const [completedRequestId, setCompletedRequestId] = useState(null);
    const [tokenDialogOpen, setTokenDialogOpen] = useState(false);
    const [signedPdfUrl, setSignedPdfUrl] = useState(null);
    const request = useRef(null);
    const pollTimer = useRef(null);
    const generation = useRef(0);
    const busy = status === 'sending' || status === 'waiting' || tokenDialogOpen;
    const downloadName = `${(pdfFile?.name || 'Document.pdf').replace(/\.pdf$/i, '')}_signed.pdf`;

    const stopMobileRequest = useCallback(() => {
        generation.current += 1;
        request.current?.abort();
        clearTimeout(pollTimer.current);
    }, []);

    // A result and PIN session only belong to the document and placement that started them.
    useEffect(() => {
        stopMobileRequest();
        setStatus('idle');
        setErrorMessage('');
        setCompletedRequestId(null);
        setTokenDialogOpen(false);
        setSignedPdfUrl(null);
        return stopMobileRequest;
    }, [pdfFile, sigBox?.page, sigBox?.percentX, sigBox?.percentY, sigBox?.percentWidth, sigBox?.percentHeight, stopMobileRequest]);

    useEffect(() => () => {
        if (signedPdfUrl) URL.revokeObjectURL(signedPdfUrl);
    }, [signedPdfUrl]);

    const validateDocument = (forToken = false) => {
        let message = '';
        if (!pdfFile) message = 'Upload a PDF first.';
        else if (forToken && pdfFile.size > MAX_PDF_BYTES) message = 'Choose a PDF of 20 MiB or less for token signing.';
        else if (!sigBox || !Number.isInteger(sigBox.page) || sigBox.page < 1
            || !['percentX', 'percentY', 'percentWidth', 'percentHeight'].every((name) => Number.isFinite(sigBox[name]))
            || sigBox.percentX < 0 || sigBox.percentY < 0
            || sigBox.percentWidth <= 0 || sigBox.percentHeight <= 0
            || sigBox.percentX + sigBox.percentWidth > 1.000001
            || sigBox.percentY + sigBox.percentHeight > 1.000001) {
            message = 'Click and drag on a PDF page to choose a signature box.';
        }
        if (message) {
            setErrorMessage(message);
            setStatus('error');
            return false;
        }
        return true;
    };

    const handleSendToMobile = async () => {
        if (busy || !validateDocument()) return;
        stopMobileRequest();
        const currentGeneration = generation.current;
        const controller = new AbortController();
        request.current = controller;
        const isCurrent = () => generation.current === currentGeneration && !controller.signal.aborted;
        setStatus('sending');
        setErrorMessage('');
        setCompletedRequestId(null);
        setSignedPdfUrl(null);

        const checkStatus = async (requestId) => {
            if (!isCurrent()) return;
            try {
                const response = await fetch(`/api/check-status/${requestId}`, { signal: controller.signal });
                if (!response.ok) throw new Error('Could not check the mobile signing request.');
                const data = await response.json();
                if (!isCurrent()) return;
                if (data.status === 'completed') {
                    setStatus('success');
                    setCompletedRequestId(requestId);
                } else if (data.status === 'error') {
                    setStatus('error');
                    setErrorMessage('Signing failed on the mobile device. Please try again.');
                } else {
                    pollTimer.current = setTimeout(() => checkStatus(requestId), 2000);
                }
            } catch (error) {
                if (isCurrent()) pollTimer.current = setTimeout(() => checkStatus(requestId), 2000);
            }
        };

        try {
            const formData = new FormData();
            formData.append('userHandle', userHandle);
            formData.append('signerName', signerName);
            formData.append('pdfDocument', pdfFile);
            ['percentX', 'percentY', 'percentWidth', 'percentHeight'].forEach((name) => formData.append(name, sigBox[name]));
            formData.append('pageNumber', sigBox.page - 1);
            const response = await fetch('/api/initiate-sign', {
                method: 'POST', body: formData, signal: controller.signal,
            });
            const data = await response.json();
            if (!isCurrent()) return;
            if (!response.ok || !data.success || !data.requestId) {
                throw new Error(data.error || 'The server could not start the mobile signing request.');
            }
            setStatus('waiting');
            checkStatus(data.requestId);
        } catch (error) {
            if (!isCurrent()) return;
            setStatus('error');
            setErrorMessage(error instanceof TypeError ? 'Could not connect to the server.' : error.message);
        }
    };

    const handleTokenSign = () => {
        if (busy || !validateDocument(true)) return;
        setErrorMessage('');
        setStatus('idle');
        setTokenDialogOpen(true);
    };

    const handleTokenSigned = (pdf) => {
        setSignedPdfUrl(URL.createObjectURL(pdf));
        setCompletedRequestId(null);
        setTokenDialogOpen(false);
        setStatus('success');
    };

    return (
        <div className="flex h-full flex-col bg-white">
            <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 p-4">
                <h3 className="font-bold text-gray-800">Sign PDF</h3>
                <button type="button" aria-label="Close signing panel" onClick={onClose} className="text-gray-400 transition hover:text-red-500"><X size={20} /></button>
            </div>
            <div className="flex flex-1 flex-col p-4">
                <label htmlFor="mobile-user-handle" className="mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">Mobile User Handle</label>
                <input id="mobile-user-handle" type="text" value={userHandle} onChange={(event) => setUserHandle(event.target.value)} className="mb-4 w-full rounded border border-gray-300 p-2 text-sm" disabled={busy || status === 'success'} />
                <label htmlFor="mobile-signer-name" className="mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">Mobile Signer Name (Appearance)</label>
                <input id="mobile-signer-name" type="text" value={signerName} onChange={(event) => setSignerName(event.target.value)} className="mb-4 w-full rounded border border-gray-300 p-2 text-sm" disabled={busy || status === 'success'} />
                {(status === 'idle' || status === 'sending' || status === 'error') && (
                    <div className="space-y-3">
                        <button type="button" onClick={handleSendToMobile} disabled={busy} className="flex w-full items-center justify-center rounded-lg bg-blue-600 py-3 font-medium text-white transition hover:bg-blue-700 disabled:bg-blue-300">
                            {status === 'sending' ? <Loader2 size={18} className="mr-2 animate-spin" /> : <Smartphone size={18} className="mr-2" />}
                            {status === 'sending' ? 'Sending Request...' : 'Send to Mobile Device'}
                        </button>
                        <button type="button" onClick={handleTokenSign} disabled={busy} className="flex w-full items-center justify-center rounded-lg border border-indigo-600 py-3 font-medium text-indigo-700 transition hover:bg-indigo-50 disabled:border-gray-300 disabled:text-gray-400"><KeyRound size={18} className="mr-2" />Sign with Token</button>
                        <p className="text-xs text-gray-500">Use a connected USB token with the local signing application. The signer name comes from your certificate.</p>
                    </div>
                )}
                {status === 'waiting' && <div role="status" className="mt-4 flex flex-col items-center justify-center rounded-lg border border-blue-100 bg-blue-50 p-6 text-center">
                    <Loader2 size={32} className="mb-3 animate-spin text-blue-600" />
                    <h4 className="mb-1 font-bold text-blue-900">Waiting for Approval</h4>
                    <p className="text-xs text-blue-700">Please check your Android tablet and authenticate to complete the signature.</p>
                </div>}
                {status === 'success' && <div role="status" className="mt-4 flex flex-col items-center justify-center gap-3 rounded-lg border border-green-100 bg-green-50 p-6 text-center">
                    <CheckCircle size={32} className="text-green-600" />
                    <h4 className="font-bold text-green-900">Document Signed!</h4>
                    <p className="text-xs text-green-700">Your signed PDF is ready to download.</p>
                    {(completedRequestId || signedPdfUrl) && <a href={signedPdfUrl || `/api/download/${completedRequestId}`} download={downloadName} className="flex w-full items-center justify-center rounded bg-green-600 py-2 font-medium text-white transition hover:bg-green-700">Download Signed PDF</a>}
                    <button type="button" onClick={() => { setStatus('idle'); setSignedPdfUrl(null); setCompletedRequestId(null); }} className="text-sm text-green-800 underline">Sign Again</button>
                </div>}
                {status === 'error' && <div role="alert" className="mt-4 flex items-start rounded border border-red-100 bg-red-50 p-3 text-sm text-red-700"><AlertCircle size={16} className="mr-2 mt-0.5 shrink-0" /><span>{errorMessage}</span></div>}
            </div>
            {tokenDialogOpen && <TokenSignDialog pdfFile={pdfFile} sigBox={sigBox} onClose={() => setTokenDialogOpen(false)} onSigned={handleTokenSigned} />}
        </div>
    );
};

export default SignControl;
