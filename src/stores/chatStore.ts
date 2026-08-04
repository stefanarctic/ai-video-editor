import { create } from 'zustand';
import type { ChatMessage } from '../types';
import { uid } from '../lib/util';

interface ChatState {
  messages: ChatMessage[];
  busy: boolean;
  setBusy: (busy: boolean) => void;
  addMessage: (role: ChatMessage['role'], content: string) => void;
  loadMessages: (messages: ChatMessage[]) => void;
  clear: () => void;
}

export const useChatStore = create<ChatState>((set) => ({
  messages: [
    {
      id: uid('msg_'),
      role: 'system',
      content: 'Ask me to assemble a rough cut, add captions, generate music, split/move/trim clips, or create mock AI media.',
      createdAt: Date.now(),
    },
  ],
  busy: false,
  setBusy: (busy) => set({ busy }),
  addMessage: (role, content) =>
    set((state) => ({
      messages: [
        ...state.messages,
        { id: uid('msg_'), role, content, createdAt: Date.now() },
      ],
    })),
  loadMessages: (messages) => set({ messages: structuredClone(messages), busy: false }),
  clear: () => set({ messages: [], busy: false }),
}));
