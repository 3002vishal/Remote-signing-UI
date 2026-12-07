import React from 'react';
import { ArrowLeft } from 'lucide-react';

const TopBar = ({ onSignClick }) => { // <-- Receive the prop
    return (
        <div className="bg-white border-b border-gray-200 px-6 py-3 flex justify-between items-center shadow-sm h-16">
            <div className="flex items-center">
                <button className="mr-4 text-gray-500 hover:text-gray-700 transition">
                    <ArrowLeft size={20} />
                </button>
                <div>
                    <h2 className="text-sm font-bold text-gray-800">Document Viewer</h2>
                    <p className="text-xs text-gray-500">Secure Mode</p>
                </div>
            </div>

            <div className="flex items-center space-x-3">
                {/* Connect the onClick handler here */}
                <button 
                    onClick={onSignClick}
                    className="flex items-center px-6 py-2 bg-white border-2 border-blue-600 text-blue-600 rounded-lg hover:bg-blue-50 transition shadow-sm font-bold text-sm"
                >
                    <span className="mr-2">✍️</span> Sign
                </button>
            </div>
        </div>
    );
};

export default TopBar;