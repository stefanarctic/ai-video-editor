import { useState } from 'react';
import MediaPanel from './MediaPanel';
import ChatPanel from './ChatPanel';
import AIPanel from './AIPanel';

type Tab = 'media' | 'chat' | 'ai';

export default function SidePanel() {
  const [tab, setTab] = useState<Tab>('media');

  return (
    <aside className="side-panel">
      <div className="panel-tabs">
        <button className={tab === 'media' ? 'active' : ''} onClick={() => setTab('media')}>Media</button>
        <button className={tab === 'chat' ? 'active' : ''} onClick={() => setTab('chat')}>Chat</button>
        <button className={tab === 'ai' ? 'active' : ''} onClick={() => setTab('ai')}>Generate</button>
      </div>
      <div className="panel-body">
        {tab === 'media' && <MediaPanel />}
        {tab === 'chat' && <ChatPanel />}
        {tab === 'ai' && <AIPanel />}
      </div>
    </aside>
  );
}
