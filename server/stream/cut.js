'use strict';
// Sneha's first sentence, as soon as Claude has written it (the streaming service, deploy/stream/server.js).
// Hidden notes ([[देखा: …]], [[गाना: …]]) never count, even half-written ones. The piece is at least 14
// letters long (as splitSpeech in safety/n8n/talk.handler.js joins very short sentences to the next).
// n8n cleans it again with the same rules as the whole reply before it is voiced.
function visibleText(raw) {
  let t = String(raw || '').replace(/\[\[[^\]]*\]\]/g, '');
  const open = t.indexOf('[[');
  if (open >= 0) t = t.slice(0, open);
  return t;
}
function firstCut(raw) {
  const v = visibleText(raw);
  const end = /[।!?.](?=\s)/g;
  let m;
  while ((m = end.exec(v))) {
    const piece = v.slice(0, m.index + 1).replace(/\s+/g, ' ').trim();
    if (piece.length >= 14) return piece;
  }
  return '';
}
if (typeof module !== 'undefined') module.exports = { firstCut, visibleText };
