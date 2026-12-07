import React, { useState } from 'react';
import { Upload } from 'lucide-react';
import { Document, Page, pdfjs } from 'react-pdf';

pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

const DocViewer = ({ pdfFile, setPdfFile, sigBox, setSigBox }) => {
    const [numPages, setNumPages] = useState(null);
    const [scale, setScale] = useState(1.0);

    // Drawing States
    const [isDrawing, setIsDrawing] = useState(false);
    const [startPos, setStartPos] = useState({ x: 0, y: 0 });
    const [activePageIndex, setActivePageIndex] = useState(null); // Track which page is being drawn on

    const onFileChange = (event) => {
        const file = event.target.files[0];
        if (file) {
            setNumPages(null);
            setPdfFile(file);
            if (setSigBox) setSigBox(null);
        }
    };

    const handleMouseDown = (e, pageIndex) => {
        if (!setSigBox) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        setIsDrawing(true);
        setActivePageIndex(pageIndex);
        setStartPos({ x, y });
        setSigBox({ x, y, width: 0, height: 0, page: pageIndex });
    };

    const handleMouseMove = (e, pageIndex) => {
        if (!isDrawing || activePageIndex !== pageIndex) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const currentX = e.clientX - rect.left;
        const currentY = e.clientY - rect.top;

        const x = Math.min(startPos.x, currentX);
        const y = Math.min(startPos.y, currentY);
        const width = Math.abs(currentX - startPos.x);
        const height = Math.abs(currentY - startPos.y);

        setSigBox({ x, y, width, height, page: pageIndex });
    };

    const handleMouseUp = (e, pageIndex) => {
        if (!isDrawing) return;
        setIsDrawing(false);
        setActivePageIndex(null);
        
        const rect = e.currentTarget.getBoundingClientRect();

        setSigBox(prev => {
            if (!prev || prev.width < 30 || prev.height < 20) return null;
            return {
                ...prev,
                percentX: prev.x / rect.width,
                percentY: prev.y / rect.height,
                percentWidth: prev.width / rect.width,
                percentHeight: prev.height / rect.height
            };
        });
    };

    return (
        <div className="bg-white rounded shadow-sm min-h-[85vh] flex flex-col h-full">
            {/* Toolbar Area */}
            <div className="flex justify-between items-center p-3 border-b border-gray-200 bg-white sticky top-0 z-10">
                <div className="flex items-center space-x-4">
                    <label className="flex items-center px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded hover:bg-blue-700 cursor-pointer transition">
                        <Upload size={16} className="mr-2" />
                        Upload PDF
                        <input type="file" accept="application/pdf" onChange={onFileChange} className="hidden" />
                    </label>
                </div>
                <div className="flex items-center space-x-2">
                    <button onClick={() => setScale((value) => Math.max(0.5, value - 0.1))} className="px-2 py-1 border rounded text-xs hover:bg-gray-100">-</button>
                    <span className="text-xs text-gray-500">{Math.round(scale * 100)}%</span>
                    <button onClick={() => setScale((value) => Math.min(3, value + 0.1))} className="px-2 py-1 border rounded text-xs hover:bg-gray-100">+</button>
                </div>
            </div>

            {/* Main Document Area */}
            <div className="flex-1 bg-gray-200 p-8 overflow-y-auto flex flex-col items-center relative">
                {!pdfFile ? (
                    <div className="flex flex-col items-center justify-center h-full text-gray-400 mt-20">
                        <Upload size={64} className="mb-4 text-gray-300" />
                        <p className="text-lg font-medium">No document loaded</p>
                    </div>
                ) : (
                    <Document file={pdfFile} onLoadSuccess={({ numPages }) => setNumPages(numPages)}>
                        {/* Map through all pages and render them vertically */}
                        {Array.from(new Array(numPages), (el, index) => (
                            <div
                                key={`page_${index + 1}`}
                                className="mb-6 shadow-lg border border-gray-300 bg-white relative cursor-crosshair select-none"
                                onMouseDown={(e) => handleMouseDown(e, index + 1)}
                                onMouseMove={(e) => handleMouseMove(e, index + 1)}
                                onMouseUp={(e) => handleMouseUp(e, index + 1)}
                                onMouseLeave={(e) => handleMouseUp(e, index + 1)}
                            >
                                <Page 
                                    pageNumber={index + 1} 
                                    scale={scale} 
                                    renderTextLayer={false} 
                                    renderAnnotationLayer={false} 
                                />

                                {/* Render visual box only if it belongs to this specific page */}
                                {sigBox && sigBox.page === index + 1 && (
                                    <div style={{
                                        position: 'absolute',
                                        left: Number.isFinite(sigBox.percentX) ? `${sigBox.percentX * 100}%` : sigBox.x,
                                        top: Number.isFinite(sigBox.percentY) ? `${sigBox.percentY * 100}%` : sigBox.y,
                                        width: Number.isFinite(sigBox.percentWidth) ? `${sigBox.percentWidth * 100}%` : sigBox.width || 0,
                                        height: Number.isFinite(sigBox.percentHeight) ? `${sigBox.percentHeight * 100}%` : sigBox.height || 0,
                                        border: '2px solid black',
                                        backgroundColor: isDrawing ? 'rgba(59, 130, 246, 0.2)' : 'transparent',
                                        pointerEvents: 'none'
                                    }}>
                                        {!isDrawing && (
                                            <div className="p-1 text-[10px] leading-tight text-black font-sans">
                                                Digitally signed by...<br />
                                                Date: ...
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        ))}
                    </Document>
                )}
            </div>
        </div>
    );
};

export default DocViewer;
