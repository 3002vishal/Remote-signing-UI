import React from 'react';
import { FileSignature, CheckCircle, Settings, CreditCard, Grid, Mail } from 'lucide-react';

const Sidebar = () => {
    const menuItems = [
        { name: 'Sign Documents', icon: <FileSignature size={20} />, active: true },
        { name: 'Verify Signatures', icon: <CheckCircle size={20} />, active: false },
        { name: 'Preferences', icon: <Settings size={20} />, active: false },
        { name: 'Subscription', icon: <CreditCard size={20} />, active: false },
        { name: 'Manage Applications', icon: <Grid size={20} />, active: false },
        { name: 'IDzone', icon: <Mail size={20} />, active: false },
    ];

    return (
        <div className="w-64 bg-white border-r border-gray-200 flex flex-col">
            {/* Logo Area */}
            <div className="h-16 flex items-center px-6 border-b border-gray-100">
                <h1 className="text-2xl font-bold text-blue-900">
                    CDAC<span className="text-red-500 italic">sign</span>
                </h1>
            </div>

            {/* User Profile Mini Card */}
            <div className="p-4 border-b border-gray-100 bg-gray-50">
                <div className="flex justify-between items-start">
                    <div>
                        {/* <p className="font-bold text-sm text-gray-800">anoop.cdac@CDAC.com</p> */}
                        {/* <p className="text-xs text-gray-500 mt-1">Renewal due on: 13-03-2026</p> */}
                    </div>
                    <button className="text-gray-400 hover:text-red-500">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                    </button>
                </div>
            </div>

            {/* Navigation Links */}
            <nav className="flex-1 py-4">
                {menuItems.map((item, index) => (
                    <div
                        key={index}
                        className={`flex items-center px-6 py-3 cursor-pointer transition-colors ${item.active
                                ? 'bg-blue-50 text-blue-600 border-r-4 border-blue-600'
                                : 'text-gray-600 hover:bg-gray-50'
                            }`}
                    >
                        <span className="mr-3">{item.icon}</span>
                        <span className="font-medium text-sm">{item.name}</span>
                    </div>
                ))}
            </nav>

            <div className="p-4 text-xs text-gray-400">
                © CDAC
            </div>
        </div>
    );
};

export default Sidebar;