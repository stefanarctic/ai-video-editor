import { useTimelineStore } from '../../stores/timelineStore';
import { parseFirstNumber } from '../util';
import { mockChatAdapter } from './mockAdapters';
import {
  addMockCaptions,
  addMockMusic,
  autoAssembleTimeline,
  deleteSelectedClip,
  generateMockMedia,
  moveSelectedClip,
  serializeTimelineSummary,
  splitSelectedClip,
  trimSelectedClip,
} from './editorTools';

export async function runEditorAgent(prompt: string): Promise<string> {
  const lower = prompt.toLowerCase();
  const actions: string[] = [];

  if (lower.includes('rough') || lower.includes('assemble') || lower.includes('edit my') || lower.includes('create a video')) {
    actions.push(autoAssembleTimeline(lower.includes('caption') || lower.includes('subtitle'), lower.includes('music')));
  } else if (lower.includes('caption') || lower.includes('subtitle')) {
    actions.push(await addMockCaptions());
  } else if (lower.includes('music') || lower.includes('song') || lower.includes('soundtrack')) {
    actions.push(await addMockMusic(prompt));
  } else if (lower.includes('split')) {
    actions.push(splitSelectedClip());
  } else if (lower.includes('delete') || lower.includes('remove selected')) {
    actions.push(deleteSelectedClip());
  } else if (lower.includes('move')) {
    actions.push(moveSelectedClip(parseFirstNumber(prompt) ?? 0));
  } else if (lower.includes('trim')) {
    actions.push(trimSelectedClip(parseFirstNumber(prompt) ?? 3));
  } else if (lower.includes('generate')) {
    const kind = lower.includes('music') || lower.includes('audio') ? 'audio' : 'image';
    actions.push(await generateMockMedia(prompt, kind));
  } else if (lower.includes('timeline') || lower.includes('status')) {
    actions.push(`Timeline: ${serializeTimelineSummary(useTimelineStore.getState().tracks)}.`);
  } else {
    actions.push(await mockChatAdapter.respond(prompt));
  }

  return actions.join('\n');
}
