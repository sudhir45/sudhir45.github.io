import { Resvg } from '@resvg/resvg-js';
import { resolve } from 'node:path';
import { drawSkyline } from './skyline';

export interface SocialCard {
	title: string;
	label: string;
	detail?: string;
}

// A shared link is rendered at build time, before a visitor's clock is available.
const skyline = drawSkyline(1, 1200, 630, false);
const font = {
	fontFiles: ['SourceSerif4-VF.ttf', 'JetBrainsMono-VF.ttf'].map((file) =>
		resolve('src/og-fonts', file)
	),
	loadSystemFonts: false,
	defaultFontFamily: 'Source Serif 4'
};
const xml = (s: string) =>
	s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const widths = new Map<string, number>();

// Measure the actual font at a fixed size. Cache word widths across the archive.
function width(word: string) {
	let value = widths.get(word);
	if (value === undefined) {
		const sample = `<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="150"><text y="110" font-family="Source Serif 4" font-size="100">${xml(word)}</text></svg>`;
		value = (new Resvg(sample, { font }).getBBox()?.width ?? 0) / 100;
		widths.set(word, value);
	}
	return value;
}

function headline(title: string) {
	const words = title
		.trim()
		.split(/\s+/)
		.map((text) => ({ text, em: width(text) }));
	const longest = Math.max(...words.map((word) => word.em));
	function wrap(limit: number) {
		const lines: string[] = [];
		let used = 0;
		for (const { text, em } of words) {
			if (!lines.length || used + em > limit) {
				lines.push(text);
				used = em + 0.27;
			} else {
				lines[lines.length - 1] += ' ' + text;
				used += em + 0.27;
			}
		}
		return lines;
	}

	// Fit to the space beside the bridge, then balance lines without shrinking the type.
	for (let size = 104; size >= 32; size -= 2) {
		let min = longest,
			max = 625 / size;
		if (min > max) continue;
		const count = wrap(max).length;
		if (count * size > 266) continue;
		while (max - min > 0.01) {
			const mid = (min + max) / 2;
			if (wrap(mid).length > count) min = mid;
			else max = mid;
		}
		return { lines: wrap(max), size };
	}
	throw new Error(`Provide a shorter share title for "${title}"`);
}

export function renderCard({ title, label, detail }: SocialCard) {
	const { lines, size } = headline(title);
	const top = 264 - ((lines.length - 1) * size) / 2 + size * 0.31;
	const text = lines
		.map((line, index) => {
			const accent = lines.length > 1 && index === lines.length - 1;
			return `<text transform="translate(66 ${top + index * size})${accent ? ' skewX(-11)' : ''}" font-size="${size}" letter-spacing="${-size * 0.035}" fill="${accent ? '#ffcc99' : '#fff5e9'}">${xml(line)}</text>`;
		})
		.join('');
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
	${skyline}
	<defs>
		<linearGradient id="shade"><stop stop-color="#070f2e" stop-opacity=".86"/><stop offset=".46" stop-color="#0e1536" stop-opacity=".72"/><stop offset=".74" stop-color="#101630" stop-opacity="0"/></linearGradient>
	<linearGradient id="water-shade" x2="0" y2="1"><stop stop-color="#080f2b" stop-opacity="0"/><stop offset=".75" stop-color="#080f2b" stop-opacity=".78"/></linearGradient>
	</defs>
	<rect width="1200" height="630" fill="url(#shade)"/>
	<rect y="485" width="1200" height="145" fill="url(#water-shade)"/>
	<g font-family="Source Serif 4" fill="#fff5e9">
	<text x="66" y="86" font-size="49" letter-spacing="-2">Sudhir<tspan fill="#ffcc99">.</tspan></text>
	${text}
	</g>
	<g font-family="JetBrains Mono" font-size="21" letter-spacing="1.6">
	<text x="1134" y="78" text-anchor="end" fill="#ffe1c0">${xml(label.toUpperCase())}</text>
	<text x="66" y="574" fill="#fff5e9">sudhir.is-a.dev</text>
	${detail ? `<text x="1134" y="574" text-anchor="end" fill="#ffe1c0">${xml(detail)}</text>` : ''}
	</g>
	</svg>`;
	const png = new Resvg(svg, { font }).render().asPng();
	return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
}
