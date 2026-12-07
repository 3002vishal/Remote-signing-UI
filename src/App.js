import React, { useState } from 'react';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import DocViewer from './components/DocViewer';
import SignControl from './components/SignControl'; 

function App() {
  const [pdfFile, setPdfFile] = useState(null);
  const [isSignPanelOpen, setIsSignPanelOpen] = useState(false);
  
  // NEW: Store the signature box coordinates
  const [sigBox, setSigBox] = useState(null); 

  return (
    <div className="flex h-screen bg-gray-100 font-sans">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <TopBar onSignClick={() => setIsSignPanelOpen(true)} />
        <main className="flex-1 flex overflow-hidden bg-gray-200 p-2 space-x-2">
           <div className="flex-1 overflow-y-auto">
               {/* Pass sigBox down */}
               <DocViewer pdfFile={pdfFile} setPdfFile={setPdfFile} sigBox={sigBox} setSigBox={setSigBox} />
           </div>

           {isSignPanelOpen && (
               <div className="w-80 bg-white shadow-lg rounded border border-gray-200 flex-shrink-0 overflow-y-auto">
                   {/* Pass sigBox down */}
                   <SignControl 
                      pdfFile={pdfFile} 
                      sigBox={sigBox}
                      onClose={() => setIsSignPanelOpen(false)} 
                   />
               </div>
           )}
        </main>
      </div>
    </div>
  );
}

export default App;