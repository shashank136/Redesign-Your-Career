// Reads the board part of a FEN for the chess diagrams in notes. Used at build time (Board/Game components)
// and in the browser (the game viewer swaps positions), so it stays free of dependencies.

export type PieceCode = `${'w' | 'b'}${'K' | 'Q' | 'R' | 'B' | 'N' | 'P'}`;
export interface Placed {
	piece: PieceCode;
	/** 0 = a-file … 7 = h-file */
	file: number;
	/** 0 = rank 8 (top row with White at the bottom) … 7 = rank 1 */
	row: number;
}

const NAMES: Record<string, string> = { K: 'King', Q: 'Queen', R: 'Rook', B: 'Bishop', N: 'Knight', P: 'pawn' };
const ORDER = 'KQRBNP';

export const square = (file: number, row: number) => `${'abcdefgh'[file]}${8 - row}`;

/** Pieces from the first field of a FEN. Throws on a malformed board so a typo in a note fails the build. */
export function parseBoard(fen: string): Placed[] {
	const rows = fen.trim().split(/\s+/)[0].split('/');
	if (rows.length !== 8) throw new Error(`FEN needs 8 ranks: ${fen}`);
	const out: Placed[] = [];
	rows.forEach((text, row) => {
		let file = 0;
		for (const ch of text) {
			if (/[1-8]/.test(ch)) file += Number(ch);
			else if (/[KQRBNPkqrbnp]/.test(ch)) {
				const upper = ch.toUpperCase();
				out.push({ piece: `${ch === upper ? 'w' : 'b'}${upper}` as PieceCode, file, row });
				file += 1;
			} else throw new Error(`Bad FEN character "${ch}": ${fen}`);
		}
		if (file !== 8) throw new Error(`FEN rank ${8 - row} has ${file} squares: ${fen}`);
	});
	return out;
}

export const toMove = (fen: string): 'White' | 'Black' => (fen.trim().split(/\s+/)[1] === 'b' ? 'Black' : 'White');

/** Plain-language list of the pieces for screen readers, e.g. "White: King g1, Queen d1, pawns a2, b2." */
export function describeBoard(fen: string): string {
	const placed = parseBoard(fen);
	return (['w', 'b'] as const)
		.map((side) => {
			const groups = [...ORDER].flatMap((kind) => {
				const at = placed.filter((p) => p.piece === `${side}${kind}`).map((p) => square(p.file, p.row)).sort();
				if (!at.length) return [];
				const name = NAMES[kind];
				return [`${at.length > 1 ? (kind === 'P' ? 'pawns' : `${name}s`) : name} ${at.join(', ')}`];
			});
			return `${side === 'w' ? 'White' : 'Black'}: ${groups.join('; ')}.`;
		})
		.join(' ');
}
