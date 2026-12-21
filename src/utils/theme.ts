import { onPage } from '@/motion/lifecycle';

type Sky = 'dawn' | 'dusk' | 'night';
declare global {
	interface Window {
		sudhirSky: (preference: string | null) => { sky: Sky; color: string; next: number };
	}
}

const overrideDuration = 3 * 60 * 60 * 1000;
let memoryChoice: string | undefined;

function currentSky() {
	let choice = memoryChoice;
	if (choice === undefined) {
		try {
			choice = localStorage.getItem('theme') ?? undefined;
		} catch {
			// Storage can be disabled.
		}
	}
	return window.sudhirSky(choice ?? null);
}

function apply(doc: Document, { sky, color } = currentSky()) {
	const root = doc.documentElement;
	root.dataset.sky = sky;
	root.classList.toggle('dark', sky !== 'dawn');
	doc.querySelectorAll<HTMLSourceElement>('source[data-dark-source]').forEach((source) => {
		source.media = sky === 'dawn' ? 'not all' : 'all';
	});
	doc.querySelector<HTMLMetaElement>('meta[data-theme-color]')?.setAttribute('content', color);
	doc.querySelectorAll<HTMLButtonElement>('[data-sky-choice]').forEach((button) => {
		button.setAttribute('aria-pressed', String(button.dataset.skyChoice === sky));
	});
	if (doc === document) document.dispatchEvent(new CustomEvent('sudhir:theme-change'));
}

onPage((signal) => {
	let timer: number;
	function refresh(animate = false) {
		window.clearTimeout(timer);
		const state = currentSky();
		const root = document.documentElement;
		if (
			root.dataset.sky !== state.sky &&
			animate &&
			!document.hidden &&
			root.dataset.motion === 'full' &&
			document.startViewTransition
		) {
			root.classList.add('sky-fade');
			const transition = document.startViewTransition(() => {
				if (!signal.aborted) apply(document);
			});
			transition.finished.finally(() => root.classList.remove('sky-fade'));
		} else {
			apply(document, state);
		}
		timer = window.setTimeout(() => refresh(true), Math.max(1, state.next - Date.now()));
	}
	refresh();
	document.querySelectorAll<HTMLButtonElement>('[data-sky-choice]').forEach((button) => {
		button.addEventListener(
			'click',
			() => {
				const choice = button.dataset.skyChoice + ':' + (Date.now() + overrideDuration);
				try {
					localStorage.setItem('theme', choice);
					memoryChoice = undefined;
				} catch {
					memoryChoice = choice;
				}
				refresh();
			},
			{ signal }
		);
	});
	window.addEventListener(
		'storage',
		(event) => {
			if (event.key === 'theme' || event.key === null) {
				memoryChoice = undefined;
				refresh();
			}
		},
		{ signal }
	);
	const resume = () => {
		if (!document.hidden) refresh();
	};
	document.addEventListener('visibilitychange', resume, { signal });
	window.addEventListener('pageshow', resume, { signal });
	window.addEventListener('focus', resume, { signal });
	signal.addEventListener('abort', () => window.clearTimeout(timer));
});
document.addEventListener('astro:before-swap', (event) => {
	apply((event as Event & { newDocument: Document }).newDocument);
});
