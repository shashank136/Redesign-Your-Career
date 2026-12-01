// A D1-shaped wrapper over Node's built-in SQLite, so the API tests run real SQL against the real migrations.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { Db, Stmt } from '../planner-api';

export function sqliteDb(...migrations: string[]): Db & { raw: DatabaseSync } {
	const raw = new DatabaseSync(':memory:');
	raw.exec('CREATE TABLE planner_docs (owner TEXT PRIMARY KEY, version INTEGER NOT NULL, doc TEXT NOT NULL, updated_at INTEGER NOT NULL)');
	for (const file of migrations) raw.exec(readFileSync(file, 'utf8'));
	const make = (sql: string, values: unknown[] = []): Stmt => ({
		bind: (...v) => make(sql, v),
		async run() {
			const r = raw.prepare(sql).run(...(values as never[]));
			return { meta: { changes: Number(r.changes) } };
		},
		async first<T>() {
			return (raw.prepare(sql).get(...(values as never[])) as T | undefined) ?? null;
		},
		async all<T>() {
			return { results: raw.prepare(sql).all(...(values as never[])) as T[] };
		},
	});
	return {
		raw,
		prepare: (sql) => make(sql),
		async batch(statements) {
			raw.exec('BEGIN');
			try {
				for (const s of statements) await s.run();
				raw.exec('COMMIT');
			} catch (e) {
				raw.exec('ROLLBACK');
				throw e;
			}
			return [];
		},
	};
}
