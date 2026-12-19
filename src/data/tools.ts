// The Toolkit registry: one entry per free tool. The /tools/ page, the nav, the home page, each tool's <ToolSEO>
// (title, description, share image, JSON-LD) and <ToolGuide> (the text under the tool) all read it.
// Adding a tool = adding one entry here; docs/NEW_TOOL_CHECKLIST.md lists the rest.
import type { ImageMetadata } from 'astro';
import plannerImage from '../assets/projects/planner.png';
import defogImage from '../assets/projects/defog-card-square.jpg';
import gameReviewImage from '../assets/covers/the-amateurs-mind-card.webp';
import defogExample from '../assets/tools/defog-example.png';
import gameReviewExample from '../assets/tools/game-review-example.png';

export interface Faq {
	q: string;
	a: string;
}

export interface Tool {
	slug: string;
	/** where the tool lives; kept stable for search */
	href: string;
	name: string;
	/** the folio number */
	page: string;
	/** "<searchTitle> | The Mindtrail" is the page title: primary keyword first, 60 characters at most in all */
	searchTitle: string;
	/** at most 155 characters, with "free" and "no sign-up" */
	metaDescription: string;
	primaryKeyword: string;
	/** phrases people search for; each appears in the guide text */
	relatedKeywords: string[];
	/** one line, with the primary keyword: cards, home Contents, related links */
	shortDescription: string;
	/** path under /public of a 1200x630 share image */
	ogImage: string;
	/** schema.org applicationCategory */
	category: 'BusinessApplication' | 'LifestyleApplication' | 'GameApplication';
	/** the card picture */
	image: ImageMetadata;
	alt: string;
	/** "What it is": 2-3 sentences, the first with the primary keyword */
	whatItIs: string[];
	/** "How to use it": 3 steps */
	howTo: [string, string, string];
	example: { text: string[]; image: ImageMetadata; alt: string; link?: { href: string; text: string } };
	/** 4-6 questions people ask */
	faq: Faq[];
	/** slugs of the other tools to link to */
	relatedTools: string[];
	relatedArticles: { href: string; text: string }[];
}

// The 16...Qf6 game from "The Amateur's Mind", as a review link (the game rides in the fragment; nothing is sent).
const EXAMPLE_GAME =
	'1. d4 d5 2. c4 e6 3. cxd5 exd5 4. Nc3 Nf6 5. Nf3 Bb4 6. Bg5 O-O 7. e3 Bg4 8. h3 Bh5 9. g4 Bg6 10. Bd3 Nc6 11. Bxg6 fxg6 12. Ne5 Nxe5 13. dxe5 h6 14. exf6 hxg5 15. fxg7 Kxg7 16. O-O Qf6 17. Qd4 Qxd4 18. exd4 c5 19. Nxd5 cxd4 20. Nxb4 a5 21. Nd3 1-0';

export const PLANNER: Tool = {
	slug: 'planner',
	href: '/planner/',
	name: 'Planner',
	page: '04',
	searchTitle: 'Free Eisenhower Matrix Planner, Printable',
	metaDescription: 'Free Eisenhower matrix planner: sort tasks by urgent and important, time-block your day and print it. No sign-up; saved in your browser.',
	primaryKeyword: 'free Eisenhower matrix planner',
	relatedKeywords: ['priority matrix template', 'time blocking planner', 'printable daily planner'],
	shortDescription: 'A free Eisenhower matrix planner: sort what matters, block your day, print it.',
	ogImage: '/images/og/planner.png',
	category: 'BusinessApplication',
	image: plannerImage,
	alt: 'The planner: a priority matrix with handwritten tasks in four boxes',
	whatItIs: [
		'The Planner is a free Eisenhower matrix planner: you sort tasks into four boxes by urgent and important, then put the ones that matter onto today.',
		'It is a priority matrix template and a time blocking planner in one screen, and it prints as a printable daily planner on Letter or A4.',
		'It writes your tasks in a handwriting font, and nothing leaves your browser.',
	],
	howTo: [
		'Type each task into a box (Do now, Plan it, Hand off or Drop it) and add an estimate like ~45m.',
		'Star up to three tasks for today.',
		'Open "Block the day", drag the starred tasks onto the times, and print if you like paper.',
	],
	example: {
		text: [
			'A Tuesday at work: "Fix flaky test in pricing service" goes in Do now (urgent and important), "Draft note: system design basics" in Plan it (important, not urgent), "Book meeting room for demo" in Hand off and "Reorganize bookmarks" in Drop it.',
			'I star the test fix, the design review comments and the note, then block 9:00 to 9:45 for the test and an hour after lunch for the note.',
		],
		image: plannerImage,
		alt: 'The planner with tasks in the four boxes: Do now, Plan it, Hand off and Drop it, and three starred for today',
	},
	faq: [
		{ q: 'Is the planner free?', a: 'Yes. It is free to use, with no sign-up and no account.' },
		{
			q: 'Is my data saved?',
			a: "Your plan is saved in this browser on your device, not on a server. It stays when you close the tab; clearing the site's data removes it, so use Export plan to keep a copy.",
		},
		{ q: 'Can I print it?', a: 'Yes. Print gives you your plan as written, or blank sheets of the matrix and the day to fill in by hand, each on its own Letter or A4 page.' },
		{ q: 'What is an Eisenhower matrix?', a: 'A 2x2 grid that sorts tasks by two questions: is it urgent, and is it important? The four boxes tell you to do it now, plan it, hand it off or drop it.' },
		{ q: 'Does it work on a phone?', a: 'Yes. It works in any modern browser on a phone, tablet or computer. Each device keeps its own plan.' },
	],
	relatedTools: ['defog', 'chess-game-review'],
	relatedArticles: [
		{ href: '/blog/senior-before-the-title/', text: 'How I prioritise by urgency and importance as an engineer' },
		{ href: '/projects/planner/', text: 'How I built the free Eisenhower matrix planner' },
	],
};

export const DEFOG: Tool = {
	slug: 'defog',
	href: '/defog/',
	name: 'Defog',
	page: '05',
	searchTitle: 'Free Brain Dump Journal for Bedtime',
	metaDescription: 'Free brain dump journal: empty your mind onto one blank page each night, then plan tomorrow. No sign-up; your pages stay on this device.',
	primaryKeyword: 'free brain dump journal',
	relatedKeywords: ['evening journal prompts', 'nightly reflection', 'clear your mind before bed'],
	shortDescription: 'A free brain dump journal: empty your mind, one page a night.',
	ogImage: '/images/og/defog.png',
	category: 'LifestyleApplication',
	image: defogImage,
	alt: 'A brush-drawn head in profile, a tangle of blue lines where the thoughts are',
	whatItIs: [
		'Defog is a free brain dump journal: one blank page a night where you write down everything still on your mind.',
		'It is a short nightly reflection, not a diary to keep up: the point is to clear your mind before bed, then decide tomorrow so you do not have to decide it at 2 a.m.',
		'If a blank page is hard, the evening journal prompts below help you start.',
	],
	howTo: ["Open Defog in the evening: today's page is ready.", 'Write whatever is on your mind, in any order, without sorting it.', 'When your head is quieter, press "Plan tomorrow" or just close the tab.'],
	example: {
		text: [
			'A real page from a busy Thursday night: a worry about a deadline I underestimated, a call to make, a flaky test I am not fixing tonight, a birthday, and an idea for a note.',
			'Nothing on it is sorted or finished. Written down, it stops going round in my head, and the next morning two of the lines become tasks in the Planner.',
		],
		image: defogExample,
		alt: 'A Defog page with six short lines: a deadline worry, a dentist call, a flaky test, a birthday and an idea',
	},
	faq: [
		{ q: 'Is Defog free?', a: 'Yes. It is free, with no sign-up and no account.' },
		{ q: 'Is my writing private?', a: 'Your pages are saved only in this browser on your device. They are never sent to a server, to analytics or into the address bar.' },
		{
			q: 'What should I write?',
			a: 'Anything still on your mind. If you need evening journal prompts: What is still on my mind? What am I worried about? What did I leave unfinished today? What do I need to remember tomorrow?',
		},
		{ q: 'Can I read or keep old pages?', a: 'Yes. Step back day by day or jump to a date in the calendar, and download every page as one Markdown file.' },
		{ q: 'When is the best time to use it?', a: 'In the evening, before bed. A few minutes is enough: the aim is a quieter head, not a long entry.' },
	],
	relatedTools: ['planner', 'chess-game-review'],
	relatedArticles: [],
};

export const GAME_REVIEW: Tool = {
	slug: 'chess-game-review',
	href: '/tools/chess-game-review/',
	name: 'Chess Game Review',
	page: '06',
	searchTitle: 'Free Chess Game Review: Find Your 3 Biggest Mistakes',
	metaDescription: 'Free chess game review: paste a PGN and Stockfish finds the three moves that cost you most, each explained in plain English. No sign-up.',
	primaryKeyword: 'free chess game review',
	relatedKeywords: ['analyze my chess game', 'chess blunder check', 'chess PGN analysis'],
	shortDescription: 'A free chess game review: find the three moments your game turned.',
	ogImage: '/images/og/chess-game-review.png',
	category: 'GameApplication',
	image: gameReviewImage,
	alt: "The cover of the note The Amateur's Mind: a bishop and a knight on a wooden board",
	whatItIs: [
		'Paste one of your games into this free chess game review and Stockfish finds the three moves that cost you the most.',
		"Each turning point gets a chess blunder check in plain English: what the move missed, the better move, and the step of your thinking you skipped. It's chess PGN analysis built on Jeremy Silman's imbalances, and the engine runs in your own browser.",
	],
	howTo: [
		'Copy your game as PGN (on chess.com or lichess, use Share or Export) and paste it in.',
		'Pick the colour you played and press "Find turning points".',
		'Open each turning point: step through the board, read what went wrong, and see the line that could have followed.',
	],
	example: {
		text: [
			"A game of mine as Black, a Queen's Gambit Declined. On move 16 I played 16...Qf6, and the review marked it \"Step 6 skipped · The blunder check\".",
			'After 16...Qf6, White can play 17.Nxd5: the knight takes my d5 pawn and hits my queen on f6 and my bishop on b4 at once. My evaluation went from +0.1 to −4.7, and 16...Bxc3 was better.',
		],
		image: gameReviewExample,
		alt: 'The review of 16...Qf6: the board after the move with a red arrow for 17.Nxd5, and "Step 6 skipped · The blunder check"',
		link: { href: `/tools/chess-game-review/#${new URLSearchParams({ pgn: EXAMPLE_GAME, side: 'b' })}`, text: 'Load this game in the free chess game review' },
	},
	faq: [
		{ q: 'Is the chess game review free?', a: 'Yes. It is free, with no sign-up. Stockfish runs in your browser, so there is no limit on games.' },
		{
			q: 'How do I analyze my chess game here?',
			a: 'Paste the game as PGN, choose White or Black, and press "Find turning points". It takes a minute or two, depending on the length of the game and your device.',
		},
		{
			q: 'Is my game sent anywhere?',
			a: 'The engine runs on your device. If the optional AI rewrite is on, the moves and positions of your three turning points (no names) go to this site and a free AI model to reword the review. "Copy link to this review" puts the game inside the link itself; nothing is stored on a server.',
		},
		{ q: 'How does it pick the turning points?', a: 'Stockfish scores every position. After move 8, the three moves of yours that cut your winning chances the most become the turning points.' },
		{ q: 'Can I review a game I played as Black?', a: 'Yes. Pick Black and the board turns so your pieces are at the bottom.' },
	],
	relatedTools: ['planner', 'defog'],
	relatedArticles: [{ href: '/blog/the-amateurs-mind/', text: "Notes on Silman's The Amateur's Mind: learning to see imbalances" }],
};

/** Every tool, in folio order. */
export const TOOLS: Tool[] = [PLANNER, DEFOG, GAME_REVIEW];

export const toolBySlug = (slug: string) => TOOLS.find((t) => t.slug === slug)!;

/** "<searchTitle> | The Mindtrail" */
export const toolTitle = (t: Tool) => `${t.searchTitle} | The Mindtrail`;
