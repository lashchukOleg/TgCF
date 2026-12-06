import { describe, expect, it } from 'vitest';
import { buildAiRequest, sanitizeAiResult } from './aiPrompts';

describe('голосовые задачи', () => {
  it('в запрос попадают аудио и сегодняшняя дата с днём недели', () => {
    const req = buildAiRequest('parseVoiceTodos', { audioBase64: 'AAA', mimeType: 'audio/webm;codecs=opus', today: '2026-12-06' });
    expect(req.parts[0].inlineData).toEqual({ mimeType: 'audio/webm', data: 'AAA' });
    expect(req.parts[1].text).toContain('Сегодня 2026-12-06 (воскресенье)');
    expect(req.schema.properties.items.items.required).toContain('dueDate');
  });

  it('ответ ИИ чистится: пустые выкидываются, лишние поля убираются', () => {
    const res = sanitizeAiResult('parseVoiceTodos', {
      transcript: 'купить молоко и срочно позвонить',
      items: [
        { title: 'Купить молоко', dueDate: '2026-12-07', priority: 'normal', extra: 1 },
        { title: ' ', dueDate: '', priority: 'high' },
        { title: 'Позвонить', dueDate: 'завтра', priority: 'urgent' },
      ],
    });
    expect(res).toEqual({
      transcript: 'купить молоко и срочно позвонить',
      items: [
        { title: 'Купить молоко', dueDate: '2026-12-07', priority: 'normal' },
        { title: 'Позвонить', dueDate: '', priority: 'normal' },
      ],
    });
  });
});
