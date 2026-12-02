/** The first `count` plain paragraphs of a note's Markdown (skips headings, quotes, lists, code and blank lines), as plain text. */
export function openingParagraphs(body = '', count = 1): string[] {
	const text = body.replace(/```[\s\S]*?```/g, '\n\n');
	return text
		.split(/\n\s*\n/)
		.map((block) => block.replace(/ /g, ' ').trim())
		.filter((block) => block && !/^(#|>|[-*+]\s|\d+\.\s|\||!\[|<)/.test(block) && !block.endsWith(':'))
		.slice(0, count)
		.map((block) =>
			block
				.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
				.replace(/(\*\*|__|\*|_|`)/g, '')
				.replace(/\s+/g, ' '),
		);
}
