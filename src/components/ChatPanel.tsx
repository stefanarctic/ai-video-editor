import { FormEvent, useState } from 'react';
import { useChatStore } from '../stores/chatStore';
import { runEditorAgent } from '../lib/ai/chatAgent';

export default function ChatPanel() {
  const [prompt, setPrompt] = useState('');
  const messages = useChatStore((state) => state.messages);
  const busy = useChatStore((state) => state.busy);
  const addMessage = useChatStore((state) => state.addMessage);
  const setBusy = useChatStore((state) => state.setBusy);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = prompt.trim();
    if (!text || busy) return;
    setPrompt('');
    addMessage('user', text);
    setBusy(true);
    try {
      addMessage('assistant', await runEditorAgent(text));
    } catch (error) {
      addMessage('assistant', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="chat-panel">
      <div className="chat-messages">
        {messages.map((message) => (
          <div key={message.id} className={`chat-message ${message.role}`}>
            {message.content}
          </div>
        ))}
      </div>
      <form className="chat-form" onSubmit={(event) => void submit(event)}>
        <textarea
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Try: assemble a rough cut with captions and music"
          rows={4}
        />
        <button className="primary" disabled={busy || !prompt.trim()}>
          {busy ? 'Working...' : 'Send'}
        </button>
      </form>
    </div>
  );
}
