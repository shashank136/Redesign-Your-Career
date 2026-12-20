import { describe, expect, it } from 'vitest';
import { buildFacts, swingInput } from '../facts';
import { parseGame } from '../game';
import { buildPrompt, copyPromptText, SYSTEM_PROMPT } from '../prompt';
import { findSwings, MATE_CP } from '../swings';
import { step } from '../steps';
import { bestReason, chipLabel, evalChange, formatEval, formatLine, ideaLine, keyImbalances, patternLine, refutation, ruleReview } from '../templates';
import { evalsFor, MOCKUP_FEN, MOCKUP_GAME, READER_GAME_BLACK, READER_MARKS, READER_PVS, SAMISCH_E4, SAMISCH_GAME } from './fixtures';

// The mockup card: 18.Bxd7 played, 18.Ne5 as the engine's move (a stand-in line; see fixtures.ts).
const mockup = () => buildFacts({ id: 1, fen: MOCKUP_FEN, played: 'Bxd7', line: ['Ne5', 'Bxb5', 'Qxb5'], reply: ['Nxd7'], evalBefore: 188, evalAfter: 45 });

describe('formatEval / formatLine', () => {
	it('formats pawns and mates from the user side', () => {
		expect([formatEval(188), formatEval(-45), formatEval(4), formatEval(10000), formatEval(-10000)]).toEqual(['+1.9', '−0.5', '0.0', 'a forced mate for you', 'a forced mate against you']);
	});
	it('numbers a line for either side to move', () => {
		expect(formatLine(MOCKUP_FEN, ['Ne5', 'Bxb5', 'Qxb5'])).toBe('18.Ne5 Bxb5 19.Qxb5');
		expect(formatLine('2r2rk1/pp1Bq1pp/4pn2/3p1p2/3P1P2/2P1PN2/PP2Q1PP/2R2RK1 b - - 0 18', ['Nxd7', 'Ne5'])).toBe('18...Nxd7 19.Ne5');
	});
});

describe('buildFacts', () => {
	it('recomputes everything from the FEN and moves', () => {
		const f = mockup();
		expect(f).toMatchObject({ moveNumber: 18, movePrefix: '18.', played: 'Bxd7', best: 'Ne5', tag: 'positional', effects: ['traded_good_piece_for_bad_bishop'] }); // Ne5 Bxb5 Qxb5 is an even trade
		expect(f.imbalances.map((i) => i.text)).toContain('e5 outpost');
	});
	it('rejects an illegal played move or line', () => {
		expect(() => buildFacts({ id: 1, fen: MOCKUP_FEN, played: 'Bxa8', line: ['Ne5'], reply: [], evalBefore: 0, evalAfter: 0 })).toThrow();
		expect(() => buildFacts({ id: 1, fen: MOCKUP_FEN, played: 'Bxd7', line: ['Ne5', 'Ne5'], reply: [], evalBefore: 0, evalAfter: 0 })).toThrow();
	});
	it('stores canonical SAN', () => {
		expect(buildFacts({ id: 1, fen: MOCKUP_FEN, played: 'Bbxd7', line: ['Nf3e5'], reply: [], evalBefore: 0, evalAfter: 0 })).toMatchObject({ played: 'Bxd7', best: 'Ne5' });
	});
});

describe('ruleReview', () => {
	it('mockup card: chips, the four steps and the rule', () => {
		const f = mockup();
		expect(keyImbalances(f).map((i) => chipLabel(i, 'w'))).toEqual(['You · up a pawn', 'Black · bad light bishop', 'You · e5 outpost']);
		expect(ruleReview(f, 'w')).toEqual({
			headline: "You traded off Black's bad bishop",
			imbalances: "You are up a pawn. Black's light-squared bishop is bad: its own pawns on b7, h7, e6, d5 hem it in. You have an outpost on e5: no Black pawn can ever drive a piece away from it.",
			plan: 'Plant a knight on e5.',
			miss: "18.Bxd7 traded your good bishop for Black's bad bishop. Your evaluation went from +1.9 to +0.5.",
			better: "18.Ne5 was better: it puts a knight on the e5 outpost. The engine's line: 18.Ne5 Bxb5 19.Qxb5.",
			rule: step(f.step).rule, // one rule per card: the step it skipped
		});
	});

	it('from Black: words flip to the user', () => {
		const f = buildFacts({ id: 2, fen: '2r2rk1/pp1Bq1pp/4pn2/3p1p2/3P1P2/2P1PN2/PP2Q1PP/2R2RK1 b - - 0 18', played: 'Qxd7', line: ['Nxd7', 'Ne5', 'Nxe5', 'dxe5'], reply: ['Ne5'], evalBefore: -100, evalAfter: -200 });
		const r = ruleReview(f, 'b');
		expect(r.better).toBe('18...Nxd7 was the right recapture: take with the f6 knight. It removes the only piece attacking your rook on c8.'); // a line over 3 moves isn't shown
		expect(r.imbalances).toMatch(/^White is /);
		expect(r.miss).toMatch(/^18\.\.\.Qxd7 .* Your evaluation went from −1\.0 to −2\.0\.$/);
	});

	it('a quiet move with no effect gets the positional rule', () => {
		const f = buildFacts({ id: 1, fen: MOCKUP_FEN, played: 'Kh1', line: ['Bd3', 'a6'], reply: ['a6'], evalBefore: 188, evalAfter: 100 });
		const r = ruleReview(f, 'w');
		expect(f.effects).toEqual([]);
		expect(r.headline).toBe("The move didn't fit the position");
		expect(r.miss).toBe("18.Kh1 didn't make use of the imbalances. Your evaluation went from +1.9 to +1.0.");
		expect(r.rule).toBe(step(f.step).rule);
		expect(r.plan).toBe('Plant a knight on e5.');
	});

	it('from the swing finder to a review, end to end', () => {
		const g = parseGame(MOCKUP_GAME);
		if ('error' in g) throw new Error(g.error);
		const evals = evalsFor(g.plies, { 34: 188, 35: 45 }, { 34: ['f3e5', 'd7b5', 'e2b5'] });
		const input = swingInput(findSwings(g.plies, evals, 'w').swings[0], 1);
		expect(input).toEqual({ id: 1, fen: g.plies[34].before, played: 'Bxd7', line: ['Ne5', 'Bxb5', 'Qxb5'], reply: [], evalBefore: 188, evalAfter: 45, idea: [], planLines: [] });
		expect(ruleReview(buildFacts(input!), 'w').better).toBe("18.Ne5 was better: it puts a knight on the e5 outpost. The engine's line: 18.Ne5 Bxb5 19.Qxb5.");
	});
});

describe("the reader's game as Black, swing finder to facts", () => {
	it('16...Qf6, 18...c5, 19...cxd4: tactical, with the new move effects and the reply line', () => {
		const g = parseGame(READER_GAME_BLACK);
		if ('error' in g) throw new Error(g.error);
		const facts = findSwings(g.plies, evalsFor(g.plies, READER_MARKS, READER_PVS), 'b').swings.map((s, i) => buildFacts(swingInput(s, i + 1)!));
		expect(facts.map((f) => [f.played, f.tag, f.effects, f.reply.slice(0, 2)])).toEqual([
			['Qf6', 'tactical', ['allowed_fork', 'removed_defender', 'missed_tactic'], ['Nxd5', 'Qe5']],
			['c5', 'tactical', ['created_hole', 'left_piece_undefended', 'missed_tactic'], ['Nxd5', 'Rad8']],
			['cxd4', 'tactical', ['ignored_threat', 'missed_tactic'], ['Nxb4', 'a5']],
		]);
	});
});

describe('tactical swings: the opponent\'s refutation, not an imbalance plan', () => {
	const reviews = () => {
		const g = parseGame(READER_GAME_BLACK);
		if ('error' in g) throw new Error(g.error);
		return findSwings(g.plies, evalsFor(g.plies, READER_MARKS, READER_PVS), 'b').swings.map((s, i) => buildFacts(swingInput(s, i + 1)!));
	};
	it('names the refutation and what it takes and hits', () => {
		const [qf6, c5, cxd4] = reviews().map((f) => ruleReview(f, 'b'));
		expect(qf6.miss).toBe('After 16...Qf6, White can play 17.Nxd5, taking your d5 pawn and hitting your queen and your bishop. Your evaluation went from +0.1 to −4.7.');
		expect(c5.miss).toBe('After 18...c5, White can play 19.Nxd5, taking your d5 pawn. Your evaluation went from +0.2 to −1.7.');
		expect(cxd4.miss).toBe('After 19...cxd4, White can play 20.Nxb4, taking your bishop. Your evaluation went from −1.7 to −5.5.');
	});
	it('the headline comes from the tactic and the rule from the skipped step; the plan points at the loose squares, not at an imbalance', () => {
		const [qf6, c5, cxd4] = reviews().map((f) => ruleReview(f, 'b'));
		expect([qf6.headline, c5.headline, cxd4.headline]).toEqual(['You allowed White a fork', 'You left a piece undefended', 'You ignored a threat']);
		expect([qf6.rule, c5.rule, cxd4.rule]).toEqual([step(6).rule, step(6).rule, step(2).rule]); // the steps they skipped
		expect(qf6.plan).toBe('Before any plan, check what White can hit after your move: f6, b4 and d5.');
		expect(cxd4.plan).toBe('Before any plan, check what White can hit after your move: b4.');
		for (const r of [qf6, c5, cxd4]) expect(r.plan).not.toMatch(/outpost|knight on|rooks|bishops|space|passed/);
		expect(c5.imbalances).toContain('outpost'); // the imbalance text and chips stay
	});
	it('check and mate are named; a tactical swing with no reply line falls back to the positional text', () => {
		const f = buildFacts({ id: 1, fen: '6k1/1p3ppp/8/8/8/8/5PPP/R5K1 b - - 0 30', played: 'b6', line: ['h6'], reply: ['Ra8#'], evalBefore: 0, evalAfter: -MATE_CP });
		expect(f.tag).toBe('tactical');
		expect(refutation(f, 'b')).toBe('After 30...b6, White can play 31.Ra8#, with mate.');
		const check = buildFacts({ id: 1, fen: '6k1/1p3pp1/7p/8/8/8/5PPP/R5K1 b - - 0 30', played: 'b6', line: ['Kh7'], reply: ['Ra8+'], evalBefore: 0, evalAfter: 0 });
		expect(refutation(check, 'b')).toBe('After 30...b6, White can play 31.Ra8+, with check.');
		expect(refutation({ ...f, reply: [] }, 'b')).toBeNull();
		expect(ruleReview({ ...f, reply: [] }, 'b').miss).toMatch(/^30\.\.\.b6 /);
	});
});

describe('evalChange', () => {
	it('labels the evaluation as the reader\'s, for White and for Black alike', () => {
		expect(evalChange({ evalBefore: 6, evalAfter: -474 })).toBe('for you: +0.1 → −4.7');
		expect(evalChange({ evalBefore: 188, evalAfter: 45 })).toBe('for you: +1.9 → +0.5');
		expect(evalChange({ evalBefore: -165, evalAfter: -MATE_CP })).toBe('for you: −1.7 → a forced mate against you');
	});
});

describe('patternLine', () => {
	const reader = () => {
		const g = parseGame(READER_GAME_BLACK);
		if ('error' in g) throw new Error(g.error);
		return findSwings(g.plies, evalsFor(g.plies, READER_MARKS, READER_PVS), 'b').swings.map((s, i) => buildFacts(swingInput(s, i + 1)!));
	};
	it('the reader\'s game: d5 and b4 are loose again and again', () => {
		expect(patternLine(reader())).toBe('Pattern: your d5 pawn and b4 bishop were left loose in 3 of 3 turning points.');
	});
	it('one repeated piece, counted in the turning points that involve it', () => {
		const [qf6, c5] = reader();
		expect(patternLine([qf6, c5])).toBe('Pattern: your d5 pawn was left loose in 2 of 2 turning points.');
	});
	it('none when no piece repeats, or with a single turning point', () => {
		const [qf6, c5, cxd4] = reader();
		expect(patternLine([c5, cxd4])).toBeNull(); // d5 once, b4 once
		expect(patternLine([qf6])).toBeNull();
		expect(patternLine([mockup(), mockup()])).toBeNull(); // positional, nothing loose
	});
});

describe('prompt', () => {
	it('is facts only, the same text for the server and the copy button', () => {
		const facts = { side: 'w' as const, positions: [mockup()] };
		const { system, user } = buildPrompt(facts);
		expect(system).toBe(SYSTEM_PROMPT);
		const json = JSON.parse(user.slice(0, user.indexOf('\n\nFor each position')));
		expect(json).toEqual({
			you_play: 'White',
			positions: [
				expect.objectContaining({ id: 1, move_number: 18, played: 'Bxd7', best: 'Ne5', line: ['Ne5', 'Bxb5', 'Qxb5'], eval_before_for_you_pawns: 1.9, eval_after_for_you_pawns: 0.5, kind: 'positional', move_effects: ['traded_good_piece_for_bad_bishop'] }),
			],
		});
		expect(json.positions[0].imbalances).toContainEqual({ type: 'outpost', owner: 'you', favours: 'you', squares: ['e5'] });
		expect(user).not.toContain(MOCKUP_FEN);
		expect(copyPromptText(facts)).toBe(`${system}\n\n${user}`);
	});
});

describe('Sämisch–Nimzowitsch 1923, reviewed as White (frozen engine facts)', () => {
	it('20.e4: the miss names the file, the plan is one sentence, "better" gives reasons from the board', () => {
		const r = ruleReview(buildFacts(SAMISCH_E4), 'w');
		expect(r.headline).toBe('You opened the f-file for Black');
		expect(r.miss).toBe('20.e4 opened the f-file toward your f2 pawn (20...fxe4 and …Rxf2). Your evaluation went from −0.8 to −2.2.');
		expect(r.plan).toBe("Plan: trade off your bad dark bishop with Bf4, and cover e4 with Bf3 before Black's knight gets there. Where to play: the centre (d6 and e4).");
		expect(r.better).toBe("20.Bf3 was better: it hits the h5 knight and covers e4 before Black's knight gets there.");
	});

	it('"better" never just restates the move: a bad bishop offered for a trade is named as one', () => {
		const f = buildFacts({ ...SAMISCH_E4, played: 'Kh1', line: ['Bf4', 'Bxf4', 'gxf4'], reply: [], idea: [], planLines: [] });
		expect(bestReason(f, 'w')).toBe('offers to trade your bad dark bishop for the d6 bishop');
		expect(ruleReview(buildFacts(SAMISCH_E4), 'w').better).not.toMatch(/puts a bishop on|a bishop on f3/);
	});

	it('a slow slide gets its own card, anchored on its costliest step: board, idea, plan and better move all from there', () => {
		const plies = (parseGame(SAMISCH_GAME) as { plies: { before: string }[] }).plies;
		// the costliest step, 17.Qd1, with the engine's facts there (depth 16), and the stretch 13.Nxc6–17.Qd1 around it
		const f = buildFacts({
			id: 1,
			fen: plies[32].before,
			played: 'Qd1',
			line: 'Nb1 a5 Qf3 Nf6 Bf4 Rfc8'.split(' '),
			reply: 'b4 Nb1 Ba4 Qe1 a5 a3'.split(' '),
			evalBefore: -21,
			evalAfter: -67,
			idea: 'b4 Nb1 Ba4 Qf3 Qe8 Bf4 Nxf4 Qxf4 Qd7 Nd2'.split(' '),
			planLines: [
				'Nb1 a5 Qf3 Nf6 Bf4 Ne4 Rc2 b4 Rfc1 Rfc8 Nd2 Ba4'.split(' '),
				'a3 a5 Na2 Nf6 Bg5 b4 axb4 axb4 Nxb4 Ba4 Qc3 Ne4'.split(' '),
				'Bf3 Nf6 Nb1 a5 Bf4 b4 a3 bxa3 bxa3 Rfc8 Qb2 a4'.split(' '),
			],
			slide: { from: plies[24].before, moves: 'Nxc6 Bxc6 h3 Qd7 Kh2 Nh5 Bd2 f5 Qd1'.split(' '), evalStart: 27, evalEnd: -75 },
		});
		const r = ruleReview(f, 'w');
		expect([f.tag, f.step]).toEqual(['positional', 4]);
		expect(r.headline).toBe('Moves 13–17: a slow slide');
		// the stretch summary stays in the miss
		expect(r.miss).toBe('No single move was a big mistake, but 13.Nxc6, 14.h3, 15.Kh2, 16.Bd2 and 17.Qd1 together took your evaluation from +0.3 to −0.8. Costliest step: 17.Qd1 (−0.5).');
		expect(ideaLine(f)).toMatch(/^…b5-b4, hitting your c3 knight/);
		expect(r.better).toBe('17.Nb1 was better: it steps away before …b5-b4 can kick it.');
		// never a move the user played in the stretch, and the target setup holds the plan's own moves
		for (const m of ['Nxc6', 'h3', 'Kh2', 'Bd2', 'Qd1']) expect(r.plan).not.toContain(` ${m}`);
		expect(r.plan).toBe('Plan: open the a-file with a3, and bring your knight to b1 (c3→b1) before …b5-b4 hits it. Where to play: the queenside (b4 and b1).');
		// the target follows "Better": the line that starts with 17.Nb1, up to its plan move
		expect(f.plan!.setup).toEqual(['c3b1']);
		expect(r.rule).toBe(step(4).rule);
		// slow slides stay out of the AI prompt (the server reviews single moves only)
		expect(buildPrompt({ side: 'w', positions: [f, buildFacts(SAMISCH_E4)] }).user).not.toContain('"played": "Qd1"');
	});

	it('a piece\'s trip is named to the last square it reaches: "reroute your knight via b1 to d2 before …b5-b4 hits it" (900k-node lines)', () => {
		const f = buildFacts({"id": 1, "fen": "r4rk1/3qb1pp/p1b1p3/1p1p1p1n/3P4/1QN3PP/PP1BPPBK/2R2R2 w - - 0 17", "played": "Qd1", "line": ["Nb1", "a5", "Qf3", "Nf6", "Bf4", "Rfc8"], "reply": ["b4", "Nb1", "Ba4", "Qe1", "a5", "a3"], "evalBefore": -9, "evalAfter": -59, "idea": ["b4", "Nb1", "f4", "Bf3", "Ba4", "Qd3", "Qe8", "g4", "Nf6", "g5"], "planLines": [["Nb1", "a5", "Qf3", "Nf6", "Bf4", "b4", "Nd2", "Rfc8", "Qe3", "Bb5", "Nf3", "Ne4"], ["a3", "a5", "Nb1", "h6", "Qc2", "Rfc8", "b4", "axb4", "Bxb4", "Bxb4", "axb4", "Qd6"], ["Bf3", "Nf6", "Nb1", "a5", "Bf4", "b4", "Qe3", "Rfc8", "Nd2", "a4", "Bg2", "a3"]], "slide": {"from": "r2q1rk1/1b2bppp/p1n1pn2/1p1pN3/3P1B2/1QN3P1/PP2PPBP/2R2RK1 w - - 2 13", "moves": ["Nxc6", "Bxc6", "h3", "Qd7", "Kh2", "Nh5", "Bd2", "f5", "Qd1"], "evalStart": 24, "evalEnd": -59}});
		expect(ruleReview(f, 'w').plan).toMatch(/^Plan: reroute your knight via b1 to d2 before …b5-b4 hits it, and /);
	});

	it('the target setup follows "Better": built from the line that starts with the better move, hidden when that line has no plan move', () => {
		// no plan line starts with 20.Bf3, so the main line (20.Bf3 …) is the target: its first move is the plan's Bf3
		const f = buildFacts({ ...SAMISCH_E4, planLines: [['a3', 'bxa3', 'Bf3'], ['a3', 'bxa3', 'Bf3'], ['Qe1', 'a5', 'Bf3']] });
		expect(f.best).toBe('Bf3');
		expect(f.plan!.groups.flat().map((t) => t.key)).toContain('piece_to:b:f3');
		expect(f.plan!.setup[0]).toBe('g2f3');
		// a better move whose line holds none of the plan's moves: no target board
		const g = buildFacts({ ...SAMISCH_E4, line: ['Qe1', 'a5'], planLines: [['a3', 'bxa3', 'Bf3'], ['a3', 'bxa3', 'Bf3'], ['Bf3', 'a5', 'a3']] });
		expect(g.plan!.groups.flat().map((t) => t.key)).toContain('piece_to:b:f3');
		expect(g.plan!.setup).toEqual([]);
	});

	it('a trade names what is taken and what takes back, from its own moves (22.Qg5, engine facts at 900k nodes)', () => {
		const f = buildFacts({
			id: 3,
			fen: 'r5k1/3q2pp/p2bp3/1b1p3Q/1p1Pp3/6PP/PP1B1rBK/1NR3R1 w - - 0 22',
			played: 'Qg5',
			line: 'a3 a5 axb4 axb4 Kh1 Bd3'.split(' '),
			reply: 'h6 Qh4 Raf8 a3 Be7 Qh5'.split(' '),
			evalBefore: -281,
			evalAfter: -414,
			idea: 'Raf8 Rge1 Bxg3+ Kxg3 R2f5 Qxf5 exf5 Bf4 g5 Be5'.split(' '),
			planLines: [
				'Kh1 Raf8 Bf4 Rxb2 Bf1 Bxf1 Rgxf1 Rxa2 Be5 Rxf1+ Rxf1 Bf8'.split(' '),
				'Bf4 Rf8 Kh1 Rxb2 Bf1 Bxf1 Rgxf1 Rxa2 Be5 Rxf1+ Rxf1 Bf8'.split(' '),
				'a3 a5 Bf4 Bd3 b3 Rf8 Kh1 Be2 Qh4 bxa3 Nc3'.split(' '),
			],
		});
		// …Rf8xf1+ takes the rook on f1, Rc1xf1 takes back: no "g1 rook", no "f8 rook" that isn't in the moves
		expect(ruleReview(f, 'w').plan).toBe('Plan: put your dark bishop on the e5 outpost (d2→e5), and trade rooks on f1 (…Rf8xf1+ takes your f1 rook, Rc1xf1 takes back). Where to play: the centre and the kingside (e5 and f1).');
	});

	it('"stops" only an idea the opponent already had: …h6 kicks the queen only because 22.Qg5 put it on g5', () => {
		const f = buildFacts({
			id: 3,
			fen: 'r5k1/3q2pp/p2bp3/1b1p3Q/1p1Pp3/6PP/PP1B1rBK/1NR3R1 w - - 0 22',
			played: 'Qg5',
			line: 'a3 a5 axb4 axb4 Kh1 Bd3'.split(' '),
			reply: 'h6 Qh4 Raf8 a3 Be7 Qh5'.split(' '),
			evalBefore: -281,
			evalAfter: -414,
		});
		expect(bestReason(f, 'w') ?? '').not.toMatch(/h7-h6|kicking the g5 queen/);
		// nor one the engine's move leaves legal and safe: …Ra8-f8 is still fine after 22.a3
		expect(bestReason(f, 'w') ?? '').not.toMatch(/Ra8-f8/);
	});

	it('a move that takes the piece away before the kick "steps away", it doesn\'t "stop" it (17.Nb1 before …b5-b4)', () => {
		const plies = (parseGame(SAMISCH_GAME) as { plies: { before: string }[] }).plies;
		const f = buildFacts({ id: 1, fen: plies[32].before, played: 'Qd1', line: 'Nb1 a5 Qf3 Nf6 Bf4 Rfc8'.split(' '), reply: 'b4 Nb1 Ba4 Qe1 a5 a3'.split(' '), evalBefore: -21, evalAfter: -67 });
		expect(bestReason(f, 'w')).toBe('steps away before …b5-b4 can kick it');
	});

	it('with no reason from the board, "better" says the edge is small instead of naming a bare move', () => {
		const f = buildFacts({ ...SAMISCH_E4, played: 'Kh1', line: ['Qe1', 'a5'], reply: [], idea: [], planLines: [] });
		expect(ruleReview(f, 'w').better).toBe("20.Qe1 was better. Small edge only: the engine prefers it, but there's no single reason. The engine's line: 20.Qe1 a5.");
	});
});
