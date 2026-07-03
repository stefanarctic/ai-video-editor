import { useState } from 'react';
import MediaPanel from './MediaPanel';
import AIPanel from './AIPanel';

export default function SidePanel() {
  const [tab, setTab] = useState<'media' | 'ai'>('media');

  return (
    <aside className="side-panel">
      <div className="panel-tabs">
        <button className={tab === 'media' ? 'active' : ''} onClick={() => setTab('media')}>
          Media
        </button>
        <button className={tab === 'ai' ? 'active' : ''} onClick={() => setTab('ai')}>
          AI Generate
        </button>
      </div>
      <div className="panel-body">{tab === 'media' ? <MediaPanel /> : <AIPanel />}</div>
    </aside>
  );
}
