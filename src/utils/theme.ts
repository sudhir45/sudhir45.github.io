import { onPage } from '@/motion/lifecycle';

const colors = { dawn: '#f6f9fc', dusk: '#101630', night: '#050d1e' };
type Sky = keyof typeof colors;

function normalize(value: string | null | undefined): Sky {
	if (value === 'light' || value === 'dawn') return 'dawn';
	return value === 'night' ? 'night' : 'dusk';
}

let sky = normalize(document.documentElement.dataset.sky);

function apply(doc: Document) {
	const root = doc.documentElement;
	root.dataset.sky = sky;
	root.classList.toggle('dark', sky !== 'dawn');
	doc.querySelectorAll<HTMLSourceElement>('source[data-dark-source]').forEach((source) => {
		source.media = sky === 'dawn' ? 'not all' : 'all';
	});
	doc
		.querySelector<HTMLMetaElement>('meta[data-theme-color]')
		?.setAttribute('content', colors[sky]);
	doc.querySelectorAll<HTMLButtonElement>('[data-sky-choice]').forEach((button) => {
		button.setAttribute('aria-pressed', String(button.dataset.skyChoice === sky));
	});
	if (doc === document) document.dispatchEvent(new CustomEvent('sudhir:theme-change'));
}

onPage((signal) => {
	apply(document);
	document.querySelectorAll<HTMLButtonElement>('[data-sky-choice]').forEach((button) => {
		button.addEventListener(
			'click',
			() => {
				sky = normalize(button.dataset.skyChoice);
				try {
					localStorage.setItem('theme', sky);
				} catch {
					/* Keep the choice in memory for this visit. */
				}
				apply(document);
			},
			{ signal }
		);
	});
});
document.addEventListener('astro:before-swap', (event) => {
	apply((event as Event & { newDocument: Document }).newDocument);
});
window.addEventListener('storage', (event) => {
	if (event.key === 'theme' || event.key === null) {
		sky = normalize(event.newValue);
		apply(document);
	}
});
