import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const useMemory = Boolean(process.env.CAPSTONE_TEST);
const filename = process.env.CAPSTONE_HISTORY_DB || fileURLToPath(new URL('./.runtime/chat-history.sqlite',import.meta.url));
if (!useMemory) mkdirSync(dirname(filename), { recursive:true });
const db = new DatabaseSync(useMemory ? ':memory:' : filename);
db.exec(`CREATE TABLE IF NOT EXISTS chat_turns (
  turn_id INTEGER PRIMARY KEY, session_id TEXT NOT NULL, recorded_at INTEGER NOT NULL, payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS chat_turn_time ON chat_turns(recorded_at);
CREATE INDEX IF NOT EXISTS chat_turn_session ON chat_turns(session_id, turn_id);`);

const retention = 7*24*60*60*1000;
const clean = db.prepare('DELETE FROM chat_turns WHERE recorded_at < ?');
const insert = db.prepare('INSERT INTO chat_turns (session_id, recorded_at, payload) VALUES (?, ?, ?)');
const summary = db.prepare(`SELECT session_id AS id, COUNT(*) AS turns, MAX(recorded_at) AS lastAt,
  (SELECT substr(json_extract(t.payload, '$.text'), 1, 70) FROM chat_turns t
    WHERE t.session_id = s.session_id ORDER BY turn_id DESC LIMIT 1) AS preview
  FROM chat_turns s GROUP BY session_id ORDER BY lastAt DESC, id`);
const detail = db.prepare('SELECT recorded_at, payload FROM chat_turns WHERE session_id = ? ORDER BY turn_id');

export function saveTurn(id, trace) {
  const now = Date.now();
  clean.run(now-retention);
  insert.run(id,now,JSON.stringify(trace));
}
export function listChats() {
  clean.run(Date.now()-retention);
  return summary.all();
}
export function readChat(id) {
  clean.run(Date.now()-retention);
  return detail.all(id).map(row=>({...JSON.parse(row.payload), recordedAt:row.recorded_at}));
}
