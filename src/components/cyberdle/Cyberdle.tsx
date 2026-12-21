import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { isFull } from '@/motion/level';
import {
	getDailyPuzzle,
	msUntilNextPuzzle,
	MAX_GUESSES,
	WORD_LENGTH,
	WORDS,
	type CyberWord
} from './words';

type Evaluation = 'correct' | 'present' | 'absent';
type GameStatus = 'playing' | 'won' | 'lost';

interface GameState {
	guesses: string[];
	status: GameStatus;
}

interface Stats {
	played: number;
	wins: number;
	currentStreak: number;
	maxStreak: number;
	distribution: number[];
	lastPuzzle: number | null;
	lastResult: 'won' | 'lost' | null;
}

const STATE_PREFIX = 'cyberdle:v1:state:';
const STATS_KEY = 'cyberdle:v1:stats';
const SEED_KEY = 'cyberdle:v1:seed';

// A random, persistent per-user offset into the word list, so every visitor
// gets a different daily word instead of everyone sharing the same one.
function getUserSeed(): number {
	try {
		const raw = localStorage.getItem(SEED_KEY);
		if (raw !== null) {
			const parsed = parseInt(raw, 10);
			if (!Number.isNaN(parsed)) return parsed;
		}
		const seed = Math.floor(Math.random() * WORDS.length);
		localStorage.setItem(SEED_KEY, String(seed));
		return seed;
	} catch {
		return 0;
	}
}

const DEFAULT_STATS: Stats = {
	played: 0,
	wins: 0,
	currentStreak: 0,
	maxStreak: 0,
	distribution: [0, 0, 0, 0, 0, 0],
	lastPuzzle: null,
	lastResult: null
};

const KEYBOARD_ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'] as const;
const RANK: Record<Evaluation, number> = { absent: 0, present: 1, correct: 2 };
// Spoken result per tile and key; the visible mark (bar or dot) carries the same meaning without colour.
const RESULT_LABEL: Record<Evaluation, string> = {
	correct: 'right place',
	present: 'wrong place',
	absent: 'not in the word'
};

// Keep the legend, tiles, keyboard and shared results in sync.
const TILE_COLORS: Record<Evaluation, { background: string; color: string }> = {
	correct: { background: 'var(--game-correct)', color: 'var(--bg)' },
	present: { background: 'var(--game-present)', color: 'var(--bg)' },
	absent: { background: 'var(--game-absent)', color: 'var(--bg)' }
};

function evaluateGuess(guess: string, answer: string): Evaluation[] {
	const result: Evaluation[] = Array.from({ length: WORD_LENGTH }, () => 'absent');
	const answerChars: (string | null)[] = answer.split('');
	const guessChars = guess.split('');

	for (let i = 0; i < WORD_LENGTH; i++) {
		if (guessChars[i] === answerChars[i]) {
			result[i] = 'correct';
			answerChars[i] = null;
		}
	}
	for (let i = 0; i < WORD_LENGTH; i++) {
		if (result[i] === 'correct') continue;
		const g = guessChars[i];
		if (g === undefined) continue;
		const idx = answerChars.indexOf(g);
		if (idx !== -1) {
			result[i] = 'present';
			answerChars[idx] = null;
		}
	}
	return result;
}

function buildKeyStates(guesses: string[], answer: string): Record<string, Evaluation> {
	const states: Record<string, Evaluation> = {};
	for (const guess of guesses) {
		const evals = evaluateGuess(guess, answer);
		for (let i = 0; i < WORD_LENGTH; i++) {
			const ch = guess[i];
			const ev = evals[i];
			if (ch === undefined || ev === undefined) continue;
			const prev = states[ch];
			if (prev === undefined || RANK[ev] > RANK[prev]) states[ch] = ev;
		}
	}
	return states;
}

function loadGameState(puzzleNumber: number): GameState | null {
	try {
		const raw = localStorage.getItem(`${STATE_PREFIX}${puzzleNumber}`);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as Partial<GameState>;
		if (!Array.isArray(parsed.guesses)) return null;
		const status: GameStatus =
			parsed.status === 'won' || parsed.status === 'lost' ? parsed.status : 'playing';
		return { guesses: parsed.guesses.filter((g) => typeof g === 'string'), status };
	} catch {
		return null;
	}
}

function saveGameState(puzzleNumber: number, state: GameState): void {
	try {
		localStorage.setItem(`${STATE_PREFIX}${puzzleNumber}`, JSON.stringify(state));
	} catch {
		/* storage unavailable — game still works for the session */
	}
}

function loadStats(): Stats {
	try {
		const raw = localStorage.getItem(STATS_KEY);
		if (!raw) return { ...DEFAULT_STATS };
		const parsed = JSON.parse(raw) as Partial<Stats>;
		return {
			...DEFAULT_STATS,
			...parsed,
			distribution: Array.isArray(parsed.distribution)
				? DEFAULT_STATS.distribution.map((_, i) => Number(parsed.distribution?.[i] ?? 0))
				: [...DEFAULT_STATS.distribution]
		};
	} catch {
		return { ...DEFAULT_STATS };
	}
}

// A streak survives only while the last result is a win on today's or yesterday's puzzle.
function normalizeStreak(stats: Stats, puzzleNumber: number): Stats {
	const alive =
		stats.lastResult === 'won' && stats.lastPuzzle !== null && puzzleNumber - stats.lastPuzzle <= 1;
	return alive || stats.currentStreak === 0 ? stats : { ...stats, currentStreak: 0 };
}

function saveStats(stats: Stats): void {
	try {
		localStorage.setItem(STATS_KEY, JSON.stringify(stats));
	} catch {
		/* ignore */
	}
}

function recordResult(prev: Stats, won: boolean, puzzleNumber: number, guessCount: number): Stats {
	if (prev.lastPuzzle === puzzleNumber) return prev; // already recorded today
	const consecutive = prev.lastPuzzle !== null && puzzleNumber === prev.lastPuzzle + 1;
	const currentStreak = won ? (consecutive ? prev.currentStreak + 1 : 1) : 0;
	const distribution = [...prev.distribution];
	if (won) {
		const idx = guessCount - 1;
		distribution[idx] = (distribution[idx] ?? 0) + 1;
	}
	return {
		played: prev.played + 1,
		wins: prev.wins + (won ? 1 : 0),
		currentStreak,
		maxStreak: Math.max(prev.maxStreak, currentStreak),
		distribution,
		lastPuzzle: puzzleNumber,
		lastResult: won ? 'won' : 'lost'
	};
}

function formatDuration(ms: number): string {
	const total = Math.max(0, Math.floor(ms / 1000));
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const pad = (n: number) => n.toString().padStart(2, '0');
	return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export default function Cyberdle() {
	const [{ puzzleNumber, answer }, setPuzzle] = useState<{
		puzzleNumber: number;
		answer: CyberWord;
	}>(() => getDailyPuzzle(new Date(), getUserSeed()));

	const [guesses, setGuesses] = useState<string[]>([]);
	const [current, setCurrent] = useState('');
	const [status, setStatus] = useState<GameStatus>('playing');
	const [stats, setStats] = useState<Stats>(DEFAULT_STATS);
	const [toast, setToast] = useState<string | null>(null);
	const [animateRow, setAnimateRow] = useState<number | null>(null);
	const [shake, setShake] = useState(false);
	const [showResult, setShowResult] = useState(false);
	const [countdown, setCountdown] = useState('');
	const [announcement, setAnnouncement] = useState('');

	const toastTimer = useRef<number | null>(null);
	const revealTimer = useRef<number | undefined>(undefined);
	useEffect(
		() => () => {
			window.clearTimeout(revealTimer.current);
			if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
		},
		[puzzleNumber]
	);
	const resultRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!showResult) return;
		const previous = document.activeElement as HTMLElement | null;
		const panel = resultRef.current;
		panel?.querySelector<HTMLButtonElement>('button')?.focus();
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault();
				setShowResult(false);
				return;
			}
			if (event.key !== 'Tab' || !panel) return;
			const elements = [...panel.querySelectorAll<HTMLElement>('button,a,input,[tabindex="0"]')];
			const first = elements[0],
				last = elements.at(-1);
			if (event.shiftKey && document.activeElement === first) {
				event.preventDefault();
				last?.focus();
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault();
				first?.focus();
			}
		};
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('keydown', onKey);
			previous?.focus();
		};
	}, [showResult]);

	const showToast = useCallback((message: string) => {
		setToast(message);
		if (toastTimer.current) window.clearTimeout(toastTimer.current);
		toastTimer.current = window.setTimeout(() => setToast(null), 1600);
	}, []);

	// Restore today's game + lifetime stats on mount.
	useEffect(() => {
		setStats(normalizeStreak(loadStats(), puzzleNumber));
		setToast(null);
		setAnnouncement('');
		setAnimateRow(null);
		setGuesses([]);
		setCurrent('');
		setStatus('playing');
		setShowResult(false);
		const saved = loadGameState(puzzleNumber);
		if (saved) {
			setGuesses(saved.guesses);
			setStatus(saved.status);
			if (saved.status !== 'playing') setShowResult(true);
		}
	}, [puzzleNumber]);

	// Countdown to the next daily puzzle.
	useEffect(() => {
		const tick = () => {
			setCountdown(formatDuration(msUntilNextPuzzle()));
			const next = getDailyPuzzle(new Date(), getUserSeed());
			setPuzzle((previous) => (previous.puzzleNumber === next.puzzleNumber ? previous : next));
		};
		tick();
		const id = window.setInterval(tick, 1000);
		return () => window.clearInterval(id);
	}, []);

	const submitGuess = useCallback(() => {
		if (status !== 'playing') return;
		if (current.length < WORD_LENGTH) {
			showToast('Not enough letters');
			setShake(true);
			window.setTimeout(() => setShake(false), 500);
			return;
		}

		const guess = current;
		const nextGuesses = [...guesses, guess];
		const won = guess === answer.word;
		const lost = !won && nextGuesses.length >= MAX_GUESSES;
		const nextStatus: GameStatus = won ? 'won' : lost ? 'lost' : 'playing';
		const revealRow = nextGuesses.length - 1;

		const spoken = evaluateGuess(guess, answer.word)
			.map((ev, i) => `${guess[i]} ${RESULT_LABEL[ev]}`)
			.join(', ');
		setAnnouncement(
			`Guess ${nextGuesses.length} of ${MAX_GUESSES}: ${spoken}.${
				won ? ' Solved.' : lost ? ` Out of attempts. The word was ${answer.word}.` : ''
			}`
		);
		setGuesses(nextGuesses);
		setCurrent('');
		setAnimateRow(revealRow);
		setStatus(nextStatus);
		saveGameState(puzzleNumber, { guesses: nextGuesses, status: nextStatus });

		if (nextStatus !== 'playing') {
			setStats((prev) => {
				const updated = recordResult(prev, won, puzzleNumber, nextGuesses.length);
				saveStats(updated);
				return updated;
			});
			const revealMs = isFull() ? WORD_LENGTH * 150 + 400 : 0;
			revealTimer.current = window.setTimeout(() => {
				setShowResult(true);
				if (won && isFull()) {
					confetti({
						particleCount: 120,
						spread: 70,
						origin: { y: 0.6 },
						disableForReducedMotion: true
					});
				} else if (!won) {
					showToast(answer.word);
				}
			}, revealMs);
		}
	}, [answer.word, current, guesses, puzzleNumber, showToast, status]);

	const handleKey = useCallback(
		(rawKey: string) => {
			if (status !== 'playing') return;
			const key = rawKey.toUpperCase();
			if (key === 'ENTER') {
				submitGuess();
			} else if (key === 'BACKSPACE' || key === 'DEL') {
				setCurrent((c) => c.slice(0, -1));
			} else if (/^[A-Z]$/.test(key)) {
				setCurrent((c) => (c.length < WORD_LENGTH ? c + key : c));
			}
		},
		[status, submitGuess]
	);

	// Physical keyboard support.
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (
				event.metaKey ||
				event.ctrlKey ||
				event.altKey ||
				(event.target as HTMLElement)?.closest(
					'input,textarea,select,[contenteditable=true],button,a,summary'
				) ||
				document.querySelector('#search-modal:not(.hidden)')
			)
				return;
			if (showResult && event.key !== 'Escape') return;
			const key = event.key;
			if (key === 'Escape') {
				setShowResult(false);
				return;
			}
			if (key === 'Enter' || key === 'Backspace' || /^[a-zA-Z]$/.test(key)) {
				event.preventDefault();
				handleKey(key);
			}
		};
		window.addEventListener('keydown', onKeyDown);
		return () => window.removeEventListener('keydown', onKeyDown);
	}, [handleKey, showResult]);

	const keyStates = useMemo(() => buildKeyStates(guesses, answer.word), [guesses, answer.word]);

	const rows = useMemo(() => {
		const out: { letters: string[]; evals: Evaluation[] | null; isCurrent: boolean }[] = [];
		for (let r = 0; r < MAX_GUESSES; r++) {
			const submitted = guesses[r];
			if (submitted !== undefined) {
				out.push({
					letters: submitted.split(''),
					evals: evaluateGuess(submitted, answer.word),
					isCurrent: false
				});
			} else if (r === guesses.length && status === 'playing') {
				const letters = Array.from({ length: WORD_LENGTH }, (_, i) => current[i] ?? '');
				out.push({ letters, evals: null, isCurrent: true });
			} else {
				out.push({
					letters: Array.from({ length: WORD_LENGTH }, () => ''),
					evals: null,
					isCurrent: false
				});
			}
		}
		return out;
	}, [guesses, current, status, answer.word]);

	const winPct = stats.played > 0 ? Math.round((stats.wins / stats.played) * 100) : 0;
	const maxDist = Math.max(1, ...stats.distribution);

	const handleShare = useCallback(async () => {
		const header = `Cyberdle #${puzzleNumber} ${status === 'won' ? guesses.length : 'X'}/${MAX_GUESSES}`;
		const grid = guesses
			.map((g) =>
				evaluateGuess(g, answer.word)
					.map((e) => (e === 'correct' ? '🟩' : e === 'present' ? '🟦' : '⬛'))
					.join('')
			)
			.join('\n');
		const url = `${window.location.origin}/cyberdle`;
		const text = `${header}\n${grid}\n${url}`;
		try {
			await navigator.clipboard.writeText(text);
			showToast('Results copied');
		} catch {
			showToast('Copy failed');
		}
	}, [answer.word, guesses, puzzleNumber, showToast, status]);

	return (
		<div className="game-layout">
			<style>{CSS}</style>

			{/* Left rail: eyebrow → title → intro → countdown, stats pinned below a hairline.
			    Collapses to a compact header above the board on narrow screens. */}
			<div className="game-intro">
				<p className="category">Daily puzzle</p>
				<h1>
					Cyber<em>dle</em>
				</h1>
				<p>Find the five-letter security term in six tries.</p>
				<div className="meta-mono">
					#{puzzleNumber} · next word in {countdown}
				</div>

				<div className="game-legend">
					<span>
						<i className="game-mark-correct" style={{ background: 'var(--game-correct)' }} />
						Right place
					</span>
					<span>
						<i className="game-mark-present" style={{ background: 'var(--game-present)' }} />
						Wrong place
					</span>
					<span>
						<i style={{ background: 'var(--game-absent)' }} />
						Absent
					</span>
				</div>
				<button type="button" onClick={() => setShowResult(true)}>
					Your results
				</button>
			</div>

			{/* Game: board + keyboard, vertically centered */}
			<div className="game-play">
				{/* Board */}
				<div className="game-board grid" role="group" tabIndex={0} aria-label="Cyberdle board">
					{rows.map((row, r) => (
						<div
							key={r}
							role="group"
							aria-label={
								row.evals
									? `Guess ${r + 1}`
									: row.isCurrent
										? `Guess ${r + 1}, in progress`
										: undefined
							}
							aria-hidden={!row.evals && !row.isCurrent ? true : undefined}
							className={`flex ${shake && row.isCurrent ? 'cd-shake' : ''}`}
						>
							{row.letters.map((letter, c) => {
								const ev = row.evals?.[c];
								const animate = animateRow === r && ev !== undefined;
								const style = ev ? TILE_COLORS[ev] : undefined;
								return (
									<div
										key={`${r}-${c}-${letter}-${ev ?? 'na'}`}
										data-next={row.isCurrent && c === current.length ? '' : undefined}
										className={`game-tile ${
											ev
												? 'border-transparent'
												: letter
													? 'border-faint text-fg cd-pop'
													: 'border-line text-fg'
										} ${ev ? `game-mark-${ev}` : ''} ${animate ? 'cd-flip' : ''}`}
										style={animate ? { ...style, animationDelay: `${c * 150}ms` } : style}
									>
										{letter}
										{ev && (
											<span className="sr-only">
												, position {c + 1}, {RESULT_LABEL[ev]}
											</span>
										)}
									</div>
								);
							})}
						</div>
					))}
				</div>

				<p className="sr-only" aria-live="polite" aria-atomic="true">
					{announcement}
				</p>

				{/* Toast */}
				<div className="game-message h-0 w-full" aria-live="polite" hidden={showResult}>
					{toast && (
						<div className="bg-fg text-bg absolute top-2 left-1/2 z-10 -translate-x-1/2 rounded-md px-4 py-2 text-sm font-medium shadow-lg">
							{toast}
						</div>
					)}
				</div>

				{/* Keyboard */}
				<div className="game-keyboard">
					{KEYBOARD_ROWS.map((rowKeys, i) => (
						<div key={i} className="game-key-row">
							{i === KEYBOARD_ROWS.length - 1 && (
								<KeyButton label="Enter" wide onPress={() => handleKey('ENTER')} />
							)}
							{rowKeys.split('').map((k) => (
								<KeyButton key={k} label={k} state={keyStates[k]} onPress={() => handleKey(k)} />
							))}
							{i === KEYBOARD_ROWS.length - 1 && (
								<KeyButton
									label="⌫"
									wide
									ariaLabel="Backspace"
									onPress={() => handleKey('BACKSPACE')}
								/>
							)}
						</div>
					))}
				</div>
			</div>

			{/* Result sheet: paper panel over the game; on mobile it also carries the stats */}
			{showResult && (
				<div
					className="fixed inset-0 z-[70] flex items-center justify-center p-5"
					ref={resultRef}
					role="dialog"
					aria-modal="true"
					aria-label="Puzzle result"
				>
					<div
						className="absolute inset-0"
						style={{ background: 'color-mix(in oklab, var(--fg) 32%, transparent)' }}
						onClick={() => setShowResult(false)}
					/>
					<div className="game-results border-line bg-bg animate-fade-up relative w-full max-w-[400px] border p-4 sm:p-6">
						<button
							onClick={() => setShowResult(false)}
							aria-label="Close result"
							className="text-faint hover:text-fg absolute top-4 right-4 text-sm transition-colors"
						>
							✕
						</button>
						<h2 className="font-display text-fg text-xl font-medium tracking-[-0.01em]">
							{status === 'playing'
								? 'Your results'
								: status === 'won'
									? 'Nice work.'
									: 'Out of attempts.'}
						</h2>
						{status !== 'playing' && (
							<p className="text-muted mt-2 text-sm leading-[1.6]">
								The word was{' '}
								<span className="text-accent font-mono font-semibold tracking-wider">
									{answer.word}
								</span>
								. {answer.clue}
							</p>
						)}

						<p role="status" className="text-accent text-sm">
							{toast === 'Results copied' || toast === 'Copy failed' ? toast : ''}
						</p>
						<div className="border-line mt-3 grid grid-cols-2 gap-x-4 gap-y-1 border-t pt-2 sm:mt-5 sm:gap-y-4 sm:pt-4">
							<StatBig value={String(stats.played)} label="Played" />
							<StatBig value={`${winPct}%`} label="Win rate" />
							<StatBig value={String(stats.currentStreak)} label="Streak" />
							<StatBig value={String(stats.maxStreak)} label="Max streak" />
						</div>

						<div className="mt-5 space-y-1.5">
							<p className="meta-mono mb-2.5 tracking-[0.06em] uppercase">Guess distribution</p>
							{stats.distribution.map((count, i) => {
								const isRowWin = status === 'won' && guesses.length === i + 1;
								return (
									<div key={i} className="flex items-center gap-2 text-xs">
										<span className="text-subtle w-3 font-mono">{i + 1}</span>
										<div className="bg-surface-2 h-5 flex-1 overflow-hidden rounded-sm">
											<div
												className="flex h-full items-center justify-end rounded-sm px-2 font-mono font-semibold text-white"
												style={{
													width: `${Math.max(8, (count / maxDist) * 100)}%`,
													background: isRowWin ? 'var(--game-correct)' : 'var(--muted)',
													color: 'var(--bg)'
												}}
											>
												{count}
											</div>
										</div>
									</div>
								);
							})}
						</div>

						{status !== 'playing' && (
							<>
								<button
									onClick={handleShare}
									className="bg-fg text-bg mt-3 w-full py-2.5 text-sm font-medium transition-opacity hover:opacity-85 sm:mt-6"
								>
									Share result
								</button>
								<a className="daily-link" href="/about/#chess">
									Try today's chess puzzle <span aria-hidden="true">→</span>
								</a>
							</>
						)}
					</div>
				</div>
			)}
		</div>
	);
}

function StatBig({ label, value }: { label: string; value: string }) {
	return (
		<div>
			<div className="font-display text-fg text-2xl font-medium tracking-[-0.015em] tabular-nums">
				{value}
			</div>
			<div className="text-subtle mt-1 font-mono text-[10px] font-medium tracking-[0.06em] uppercase">
				{label}
			</div>
		</div>
	);
}

function KeyButton({
	label,
	state,
	wide,
	ariaLabel,
	onPress
}: {
	label: string;
	state?: Evaluation;
	wide?: boolean;
	ariaLabel?: string;
	onPress: () => void;
}) {
	const style = state ? TILE_COLORS[state] : undefined;
	const name = ariaLabel ?? label;
	return (
		<button
			type="button"
			aria-label={state ? `${name}, ${RESULT_LABEL[state]}` : name}
			onClick={(event) => {
				onPress();
				if (event.detail > 0) event.currentTarget.blur();
			}}
			style={style}
			className={`game-key ${
				wide ? 'flex-[1.5] text-[11px]' : 'flex-1'
			} ${state ? `game-mark-${state}` : 'bg-line/60 text-fg hover:bg-line'}`}
		>
			{label}
		</button>
	);
}

const CSS = `
html[data-motion='full'] {
	.cd-pop { animation: cd-pop 0.1s ease-in-out; }
	.cd-flip { animation: cd-flip 0.5s ease forwards; backface-visibility: hidden; }
	.cd-shake { animation: cd-shake 0.5s ease-in-out; }
}
@keyframes cd-pop { 0% { transform: scale(0.85); } 50% { transform: scale(1.08); } 100% { transform: scale(1); } }
@keyframes cd-flip { 0% { transform: rotateX(0deg); } 50% { transform: rotateX(-90deg); } 100% { transform: rotateX(0deg); } }
@keyframes cd-shake {
	10%, 90% { transform: translateX(-1px); }
	20%, 80% { transform: translateX(2px); }
	30%, 50%, 70% { transform: translateX(-4px); }
	40%, 60% { transform: translateX(4px); }
}
`;
