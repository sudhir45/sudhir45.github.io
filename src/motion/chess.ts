import { onPage } from './lifecycle';
import {
	puzzle,
	dayNumber,
	indiaTime,
	dayMs,
	isWhite,
	moves,
	squareName,
	play
} from '../utils/dailyChess';
const names: Record<string, string> = {
	K: 'king',
	Q: 'queen',
	R: 'rook',
	B: 'bishop',
	N: 'knight'
};
// The same silhouettes use an explicit fill for each side across browsers.
const icons: Record<string, string> = {
	K: 'M21 14V9h-5V5h5V1h6v4h5v4h-5v5Q33 8 39 14Q46 22 34 32H14Q2 22 9 14Q15 8 21 14ZM14 32H34L35 37H13ZM11 37H37L40 43H8Z',
	Q: 'M12 33L5 15L16 23L24 8L32 23L43 15L36 33ZM12 33H36L35 37H13ZM11 37H37L40 43H8ZM2 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M21 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0M40 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
	R: 'M8 6H15V12H20V6H28V12H33V6H40V17L34 21H14L8 17ZM14 21H34V34H14ZM14 34H34L38 38H10ZM9 38H39V43H9Z',
	B: 'M21 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0M24 9Q5 24 17 32H31Q40 26 32 17L24 25L21 22L29 14ZM15 32H33V37H15ZM11 37H37L41 43H7Z',
	N: 'M10 37Q13 30 21 21L11 26L5 22L14 10L13 4L20 8L26 4L27 9Q41 14 37 37ZM9 37H38L41 43H7ZM15 16L17 15'
};

onPage((signal) => {
	const root = document.querySelector<HTMLElement>('[data-chess]');
	if (!root) return;
	const board = root.querySelector<HTMLElement>('.board')!;
	const cells = Array.from(board.querySelectorAll('button'));
	const status = root.querySelector<HTMLElement>('.feedback span')!;
	const level = root.querySelector<HTMLElement>('[data-level]')!;
	const steps = root.querySelector<HTMLElement>('.steps')!;
	const cyberdle = root.querySelector<HTMLAnchorElement>('.daily-link')!;
	const hint = root.querySelector<HTMLButtonElement>('[data-hint]')!;
	const reset = root.querySelector<HTMLButtonElement>('[data-reset]')!;
	let day = dayNumber(Date.now());
	let game = puzzle(day);
	const challenge = root.querySelector<HTMLElement>('[data-challenge]')!;
	let position = game.board,
		ply = 0;
	function setupChallenge() {
		const count = (game.line.length + 2) / 4;
		level.textContent = ['', 'Easy', 'Medium', 'Hard'][count]!;
		challenge.textContent = 'mate in ' + ['', 'one', 'two', 'three'][count] + '?';
		steps.replaceChildren(...Array.from({ length: count }, () => document.createElement('span')));
	}
	function progress() {
		const count = steps.childElementCount;
		const completed = solved ? count : ply / 4;
		Array.from(steps.children).forEach((step, i) => {
			step.classList.toggle('done', i < completed);
			step.classList.toggle('current', i === completed);
		});
		steps.setAttribute(
			'aria-label',
			solved ? 'Puzzle solved' : 'Move ' + (completed + 1) + ' of ' + count
		);
	}
	let selected = -1,
		solved = false,
		focus = 0;
	let drag:
		{ id: number; from: number; x: number; y: number; active: boolean; prior: number } | undefined;
	let retry: number | undefined, midnight: number;
	const instructions = 'White to move.';
	let markerTimer: number | undefined;
	function clearMarker() {
		window.clearTimeout(markerTimer);
		board.querySelector('[data-result]')?.removeAttribute('data-result');
	}
	function markMove(i: number, correct: boolean, permanent = false) {
		clearMarker();
		cells[i]!.dataset.result = correct ? 'correct' : 'wrong';
		if (!permanent) markerTimer = window.setTimeout(clearMarker, 1350);
	}
	function announce(message: string, visible = false) {
		status.classList.toggle('visually-hidden', !visible);
		status.textContent = message;
	}
	function render(view = position) {
		const legal = new Set(
			selected < 0 ? [] : Array.from(moves(position, true, selected), (m) => m.to)
		);
		cells.forEach((cell, i) => {
			const piece = view.get(i);
			const white = !!piece && isWhite(piece);
			const label = piece ? (white ? 'White ' : 'Black ') + names[piece.toUpperCase()] : 'empty';
			const path = cell.querySelector('path')!;
			if (piece) path.setAttribute('d', icons[piece.toUpperCase()]!);
			else path.removeAttribute('d');
			cell.classList.toggle('white', white);
			cell.classList.toggle('target', legal.has(i));
			cell.classList.toggle('capture', legal.has(i) && !!piece);
			cell.classList.toggle(
				'destination',
				(solved || ply > 0) &&
					(i === game.line[solved ? ply : ply - 2] || i === game.line[solved ? ply + 1 : ply - 1])
			);
			cell.setAttribute(
				'aria-label',
				squareName(i) + ', ' + label + (legal.has(i) ? ', legal move' : '')
			);
			cell.setAttribute('aria-pressed', String(selected === i));
			cell.tabIndex = i === focus ? 0 : -1;
		});
		cyberdle.hidden = !solved;
		hint.disabled = solved || retry !== undefined;
		progress();
	}
	function cancelDrag() {
		if (!drag) return;
		const source = cells[drag.from]!;
		source.classList.remove('dragging');
		source.querySelector('span')!.style.removeProperty('transform');
		board.querySelector('.hovering')?.classList.remove('hovering');
		drag = undefined;
	}
	function restart(message = instructions) {
		cancelDrag();
		window.clearTimeout(retry);
		retry = undefined;
		position = game.board;
		setupChallenge();
		ply = 0;
		solved = false;
		selected = -1;
		focus = cells.findIndex((_, i) => isWhite(position.get(i) ?? 'a'));
		clearMarker();
		announce(message, true);
		render();
	}
	function select(i: number) {
		clearMarker();
		selected = i;
		announce(
			i < 0 ? instructions : 'Move the ' + names[position.get(i)!] + ' from ' + squareName(i) + '.',
			true
		);
		render();
	}
	function activate(i: number) {
		if (solved || retry !== undefined) return;
		focus = i;
		const piece = position.get(i);
		if (piece && isWhite(piece)) {
			select(i === selected ? -1 : i);
			return;
		}
		if (selected < 0) {
			announce('Choose a white piece first.', true);
			return;
		}
		const move = Array.from(moves(position, true, selected)).find((m) => m.to === i);
		if (!move) {
			markMove(i, false);
			announce('Illegal move. Try a highlighted square.');
			return;
		}
		selected = -1;
		const correct = move.from === game.line[ply] && i === game.line[ply + 1];
		const mate = correct && ply + 2 === game.line.length;
		markMove(i, correct, mate);
		if (mate) {
			solved = true;
			position = move.next;
			render();
			announce('Checkmate! A new puzzle arrives at midnight IST.', true);
			return;
		}
		announce(correct ? 'Correct. Black to move.' : 'That move lets Black escape. Try again.');
		retry = window.setTimeout(
			() => {
				retry = undefined;
				if (correct) {
					const from = game.line[ply + 2]!,
						to = game.line[ply + 3]!;
					const name = names[move.next.get(from)!.toUpperCase()];
					position = play(move.next, from, to);
					ply += 4;
					announce(
						'Black moved the ' +
							name +
							' from ' +
							squareName(from) +
							' to ' +
							squareName(to) +
							'. White to move.',
						true
					);
				}
				render();
			},
			correct ? 550 : 850
		);
		render(move.next);
	}
	function hit(e: PointerEvent) {
		const r = board.getBoundingClientRect();
		const x = Math.floor(((e.clientX - r.left - board.clientLeft) * 8) / board.clientWidth);
		const y = Math.floor(((e.clientY - r.top - board.clientTop) * 8) / board.clientHeight);
		return x < 0 || x > 7 || y < 0 || y > 7 ? -1 : y * 8 + x;
	}
	cells.forEach((cell, i) => {
		cell.addEventListener(
			'click',
			(e) => {
				if (!e.detail || !cell.classList.contains('white')) activate(i);
			},
			{ signal }
		);
		cell.addEventListener(
			'keydown',
			(e) => {
				if (e.key === 'Escape') {
					cancelDrag();
					if (!solved && retry === undefined) select(-1);
					return;
				}
				const next = (
					{
						ArrowLeft: i % 8 ? i - 1 : i,
						ArrowRight: i % 8 < 7 ? i + 1 : i,
						ArrowUp: i - 8,
						ArrowDown: i + 8
					} as Record<string, number>
				)[e.key];
				if (next === undefined) return;
				e.preventDefault();
				if (!cells[next]) return;
				cell.tabIndex = -1;
				focus = next;
				cells[next].tabIndex = 0;
				cells[next].focus();
			},
			{ signal }
		);
		cell.addEventListener(
			'pointerdown',
			(e) => {
				if (
					!e.isPrimary ||
					e.button !== 0 ||
					solved ||
					retry !== undefined ||
					!cell.classList.contains('white')
				)
					return;
				cell.setPointerCapture(e.pointerId);
				drag = {
					id: e.pointerId,
					from: i,
					x: e.clientX,
					y: e.clientY,
					active: false,
					prior: selected
				};
				focus = i;
				select(i);
			},
			{ signal }
		);
	});
	board.addEventListener(
		'pointermove',
		(e) => {
			if (!drag || e.pointerId !== drag.id) return;
			const dx = e.clientX - drag.x,
				dy = e.clientY - drag.y;
			if (!drag.active && Math.hypot(dx, dy) < 5) return;
			drag.active = true;
			const source = cells[drag.from]!;
			source.classList.add('dragging');
			source.querySelector('span')!.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
			board.querySelector('.hovering')?.classList.remove('hovering');
			cells[hit(e)]?.classList.add('hovering');
		},
		{ signal }
	);
	board.addEventListener(
		'pointerup',
		(e) => {
			if (!drag || e.pointerId !== drag.id) return;
			const { from, prior, active } = drag;
			const to = hit(e);
			cancelDrag();
			if (to < 0) select(-1);
			else if (to !== from) activate(to);
			else if (!active && prior === from) select(-1);
		},
		{ signal }
	);
	board.addEventListener(
		'lostpointercapture',
		(e) => {
			if (drag?.id === e.pointerId) cancelDrag();
		},
		{ signal }
	);
	hint.addEventListener(
		'click',
		() => {
			select(game.line[ply]!);
		},
		{ signal }
	);
	reset.addEventListener('click', () => restart(), { signal });
	function refresh() {
		const now = Date.now();
		if (day !== dayNumber(now)) {
			day = dayNumber(now);
			game = puzzle(day);
			restart('A new puzzle is ready. White to move.');
		}

		window.clearTimeout(midnight);
		midnight = window.setTimeout(refresh, dayMs - (indiaTime(now) % dayMs) + 25);
	}
	document.addEventListener('visibilitychange', refresh, { signal });
	window.addEventListener('pageshow', refresh, { signal });
	signal.addEventListener('abort', () => {
		window.clearTimeout(midnight);
		window.clearTimeout(retry);
		cancelDrag();
	});
	restart();
	refresh();
	root.classList.add('is-ready');
	// Astro may have followed the fragment while the game still had no height.
	if (location.hash === '#chess' && board.getBoundingClientRect().bottom > innerHeight) {
		const target = root.offsetHeight <= innerHeight ? root : board.parentElement!;
		target.scrollIntoView({ block: 'center', behavior: 'instant' });
	}
});
