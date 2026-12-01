// Fails the build when a note still has an Obsidian embed like ![[image.png]], which renders as a broken image.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const walk = (dir) =>
	readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
	);

const bad = walk('src/content')
	.filter((f) => /\.mdx?$/.test(f))
	.flatMap((f) =>
		readFileSync(f, 'utf8')
			.split('\n')
			.flatMap((line, i) => (/!\[\[.+?\]\]/.test(line) ? [`${f}:${i + 1}: ${line.trim()}`] : [])),
	);

if (bad.length) {
	console.error('Obsidian embeds found (use ![alt](/images/file.png) instead):\n' + bad.join('\n'));
	process.exit(1);
}
