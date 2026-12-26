/** The professional's note to the client: plain text, line breaks kept. Empty means no note is shown. */
export const NOTE_MAX = 600;
export const cleanNote = (v: unknown) => (typeof v === 'string' ? v : '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, NOTE_MAX);
