import { medium, hard } from '../data/chessStudies';
// Pawnless studies, no castling rights. Squares run from a8 (0) to h1 (63).
export type Position = Map<number, string>;
export const squareName = (i: number) => 'abcdefgh'.charAt(i % 8) + (8 - Math.floor(i / 8));
export const isWhite = (p: string) => p === p.toUpperCase();
const straight = [
	[1, 0],
	[-1, 0],
	[0, 1],
	[0, -1]
] as const;
const diagonal = [
	[1, 1],
	[1, -1],
	[-1, 1],
	[-1, -1]
] as const;
const all = [...straight, ...diagonal];
const knight = [
	[2, 1],
	[2, -1],
	[-2, 1],
	[-2, -1],
	[1, 2],
	[1, -2],
	[-1, 2],
	[-1, -2]
] as const;

function* attacks(board: Position, from: number, piece: string) {
	const kind = piece.toUpperCase();
	const directions =
		kind === 'N' ? knight : kind === 'B' ? diagonal : kind === 'R' ? straight : all;
	for (const [dx, dy] of directions) {
		let x = (from % 8) + dx,
			y = Math.floor(from / 8) + dy;
		while (x >= 0 && x < 8 && y >= 0 && y < 8) {
			const to = y * 8 + x;
			yield to;
			if (board.has(to) || kind === 'K' || kind === 'N') break;
			x += dx;
			y += dy;
		}
	}
}
export function inCheck(board: Position, white: boolean) {
	const king = white ? 'K' : 'k';
	for (const [from, piece] of board) {
		if (isWhite(piece) === white) continue;
		for (const to of attacks(board, from, piece)) if (board.get(to) === king) return true;
	}
	return false;
}
export function play(board: Position, from: number, to: number) {
	const next = new Map(board);
	next.set(to, next.get(from)!);
	next.delete(from);
	return next;
}
export function* moves(board: Position, white: boolean, only?: number) {
	for (const [from, piece] of board) {
		if (isWhite(piece) !== white || (only !== undefined && from !== only)) continue;
		for (const to of attacks(board, from, piece)) {
			const target = board.get(to);
			if (target && (isWhite(target) === white || target.toUpperCase() === 'K')) continue;
			const next = play(board, from, to);
			if (!inCheck(next, white)) yield { from, to, next };
		}
	}
}
export function solution(board: Position) {
	let mate;
	for (const move of moves(board, true)) {
		if (!inCheck(move.next, false) || !moves(move.next, false).next().done) continue;
		if (mate) return undefined;
		mate = move;
	}
	return mate;
}
export const dayMs = 86400000;
export const indiaTime = (now: number) => now + 330 * 60000;
export const dayNumber = (now: number) => Math.floor(indiaTime(now) / dayMs);

function easy(day: number) {
	// Seeded positions stay identical across browsers. Alternate material every day.
	let seed = day;
	const pick = (n: number) => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return Math.floor((seed * n) / 4294967296);
	};
	const material = ['QRn', 'RBr', 'QNb', 'RRn', 'QBr', 'RNb', 'QRb', 'QNr'][day % 8]!;
	for (let trial = 0; trial < 400; trial++) {
		const black = pick(8) + (pick(2) ? 56 : 0);
		const board: Position = new Map([[black, 'k']]);
		for (const key of 'K' + material) board.set(pick(64), key);
		if (board.size !== 5 || inCheck(board, false) || inCheck(board, true)) continue;
		const mate = solution(board);
		if (mate) return { board, mate };
	}
	// Pre-verified positions with matching material for bounded generation time.
	const fallback = [
		[56, 11, 17, 5, 29],
		[3, 19, 24, 5, 6],
		[62, 46, 41, 25, 36],
		[57, 15, 44, 54, 16],
		[63, 22, 52, 62, 4],
		[3, 19, 21, 7, 61],
		[56, 32, 17, 46, 29],
		[3, 19, 41, 1, 0]
	][day % 8]!;
	const board: Position = new Map(
		fallback.map((square, i) => [square, ('kK' + material).charAt(i)])
	);
	return { board, mate: solution(board)! };
}

export function puzzle(day: number) {
	// Two easier days, three medium and two hard per week.
	const slot = day % 7;
	if (slot === 0 || slot === 3) {
		const { board, mate } = easy(day);
		return { board, line: [mate.from, mate.to] };
	}
	const difficult = slot === 2 || slot === 5;
	const library = difficult ? hard : medium;
	const order = difficult ? [2, 5] : [1, 4, 6];
	const index = Math.floor(day / 7) * order.length + order.indexOf(slot);
	const [pieces, squares, line] = library[index % library.length]!;
	// All eight symmetries preserve pawnless positions.
	const variant = Math.floor(index / library.length) % 8;
	const orient = (square: number) => {
		const s = variant & 4 ? (square % 8) * 8 + Math.floor(square / 8) : square;
		return s ^ (variant & 1 ? 7 : 0) ^ (variant & 2 ? 56 : 0);
	};
	const board: Position = new Map(squares.map((s, i) => [orient(s), pieces.charAt(i)]));
	return { board, line: line.map(orient) };
}
