import type { APIRoute } from 'astro';

// Generate the skyline at build time. The browser only requests the selected image.
// The #live SVG fragment opts into motion, so still images remain the default.
export function getStaticPaths() {
	return (['dawn', 'dusk', 'night'] as const).flatMap((sky, mode) =>
		(['wide', 'phone', 'strip', 'small'] as const).map((size) => ({
			params: { sky: sky + '-' + size },
			props: { mode, size }
		}))
	);
}
export const GET: APIRoute = ({ props }) => {
	const { mode, size } = props;
	const narrow = size === 'phone' || size === 'small';
	const strip = size === 'strip' || size === 'small';
	return new Response(draw(mode, narrow ? 390 : 1440, strip ? 300 : 820, strip), {
		headers: { 'Content-Type': 'image/svg+xml' }
	});
};

// Deterministic coordinates let dawn, dusk and night share a single skyline.
function draw(mode: 0 | 1 | 2, w: number, h: number, small: boolean) {
	const phone = w <= 620,
		ratio = w / h,
		W = 1440,
		H = 1440 / ratio,
		base = H * (small ? 0.79 : phone ? 0.8 : 0.73),
		deck = base + H * 0.036,
		span = phone ? 880 : 422,
		ax = phone ? 245 : 850,
		bx = ax + span,
		sx = ax + span * 0.55,
		sy =
			base -
			H *
				(small
					? 0.27
					: phone
						? ([0.11, 0.166, 0.196] as const)[mode]
						: ([0.165, 0.265, 0.38] as const)[mode]),
		u = phone ? 2.1 : 1,
		z = Math.min(u, H / 700),
		id = 'bay';
	let seed = 78;
	function r() {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	}
	const [top, mid, rim, sea, end, far, near, ink, day, light] = (
		[
			[
				'#122e51',
				'#658ca5',
				'#ffceb1',
				'#6895a4',
				'#f6f9fc',
				'#9d8291',
				'#495777',
				'#1a3550',
				'#fff2bf',
				'#fff7cf'
			],
			[
				'#111a3e',
				'#695184',
				'#ff9871',
				'#5e517e',
				'#101630',
				'#98526c',
				'#432f58',
				'#111932',
				'#ffdfa3',
				'#ffbc72'
			],
			[
				'#040922',
				'#132452',
				'#45588c',
				'#213969',
				'#050d1e',
				'#293762',
				'#141e43',
				'#060c22',
				'#fff6da',
				'#ffdb96'
			]
		] as const
	)[mode];
	const f = (n: number) => Math.round(n * 10) / 10,
		pt = (x: number, y: number) => f(x) + ' ' + f(y);
	// Stretch the waterfront to fill the header, but use an independent viewport for the disc.
	const layer = `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">`;
	let a = '<svg id="live" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><defs>';
	function grad(name: string, stops: [number, string, number?][], rad = false) {
		let t = rad ? 'radialGradient' : 'linearGradient';
		a +=
			'<' +
			t +
			' id="' +
			id +
			name +
			'" ' +
			(rad ? '' : 'x2="0" y2="1"') +
			'>' +
			stops
				.map(
					([p, col, o = 1]) =>
						'<stop offset="' + p + '" stop-color="' + col + '" stop-opacity="' + o + '"/>'
				)
				.join('') +
			'</' +
			t +
			'>';
	}
	grad('sky', [
		[0, top],
		[0.48, mid],
		[0.93, rim],
		[1, mode === 2 ? '#555587' : '#ffd199']
	]);
	grad('water', [
		[0, sea],
		[0.7, mode === 0 ? '#42637b' : end],
		[1, mode === 0 ? '#344764' : end]
	]);
	grad(
		'halo',
		[
			[0, day, 0.87],
			[0.32, mode === 2 ? '#91afff' : rim, 0.45],
			[1, rim, 0]
		],
		true
	);
	a += `</defs><style>
#live:target .tide { animation: tide 5s ease-in-out infinite alternate }
#live:target .boat { animation: rock 6s ease-in-out infinite alternate }
#live:target .lights { animation: tide 3s ease-in-out infinite alternate }
#live:target .running { animation: drive 39s linear infinite }
#live:target .outbound { animation: drive 55s linear reverse infinite }
@keyframes drive {from{transform:translateX(-1440px)}to{transform:translateX(1440px)}}
@keyframes tide {from{opacity:.4}to{opacity:1}}
@keyframes rock {from{transform:translateY(-1px)}to{transform:translateY(2px)}}
</style>`;
	const url = (n: string) => 'url(#' + id + n + ')';
	function rect(x: number, y: number, width: number, height: number, c: string, o = 1) {
		a +=
			'<rect x="' +
			f(x) +
			'" y="' +
			f(y) +
			'" width="' +
			f(width) +
			'" height="' +
			f(height) +
			'" fill="' +
			c +
			'" opacity="' +
			f(o) +
			'"/>';
	}
	function dot(x: number, y: number, size: number, c: string, o = 1) {
		a +=
			'<circle cx="' +
			f(x) +
			'" cy="' +
			f(y) +
			'" r="' +
			f(size) +
			'" fill="' +
			c +
			'" opacity="' +
			f(o) +
			'"/>';
	}
	function path(s: string, c: string, width = 0, o = 1) {
		a +=
			'<path d="' +
			s +
			'" ' +
			(width
				? 'fill="none" stroke="' + c + '" stroke-width="' + f(width) + '"'
				: 'fill="' + c + '"') +
			' opacity="' +
			f(o) +
			'"/>';
	}
	a += layer;
	rect(0, 0, W, base + 1, url('sky'));
	dot(sx, sy, Math.min(span * 0.86, H * 0.52), url('halo'));
	for (let i = 0; i < 210; i++) {
		let x = r() * W,
			y = r() * base * 0.72,
			t = r();
		if (mode === 2 || i < 32) dot(x, y, (0.4 + t) * u, day, mode === 2 ? t * 0.8 : 0.32);
	}
	const radius = Math.min(span * (mode === 2 ? 0.084 : 0.166), H * 0.104);
	a += `</svg><svg x="${(100 * (sx - radius)) / W}%" y="${(100 * (sy - radius)) / H}%" width="${(200 * radius) / W}%" height="${(200 * radius) / H}%" viewBox="${sx - radius} ${sy - radius} ${2 * radius} ${2 * radius}">`;
	dot(sx, sy, radius, day);
	if (mode === 2)
		for (let i = 0; i < 11; i++)
			dot(
				sx + (r() - 0.5) * radius,
				sy + (r() - 0.5) * radius,
				r() * radius * 0.25,
				'#d6d2b5',
				0.2
			);
	a += '</svg>' + layer;
	for (let i = 0; i < 68; i++) {
		let x = r() * 1600 - 100,
			y = base * (0.42 + r() * 0.54),
			l = r() * 238 + 24;
		path(
			'M' +
				pt(x, y) +
				'q' +
				pt(l * 0.38, -r() * 9 * z) +
				' ' +
				pt(l, -r() * 3 * z) +
				'l' +
				pt(-l * 0.65, 4 * z) +
				'Z',
			i % 4 === 0 ? day : mid,
			0,
			mode === 2 ? 0.1 : 0.18
		);
	}
	if (mode !== 2)
		for (let i = 0; i < 6; i++) {
			let x = sx - span * 0.39 + i * 18 * u,
				y = sy - 49 * z - Math.sin(i * 0.87) * 13 * u;
			path(
				'M' +
					pt(x, y) +
					'q' +
					pt(5 * u, -u) +
					' ' +
					pt(8 * u, 4 * u) +
					'q' +
					pt(3 * u, -6 * u) +
					' ' +
					pt(8 * u, -6 * u),
				ink,
				1.35 * u,
				0.8
			);
		}
	// Keep the buildings fixed when the sky changes.
	seed = 830;
	for (let j = 0; j < 3; j++) {
		for (let x = -5; x < W;) {
			let width = (7 + r() * 25) * u,
				ht =
					(10 + r() ** 2 * (55 + 65 * Math.abs(Math.sin(x / 135)))) *
					z *
					(j === 0 ? 1.16 : j === 1 ? 0.94 : 0.55),
				y = base - ht,
				c = [far, near, ink][j] ?? ink;
			rect(x, y, width, ht + 1, c, 0.9);
			rect(x + width * 0.2, y - 6 * z, width * 0.4, 8 * z, c, 0.9);
			if (ht > 65 * z) rect(x + width * 0.3, y - 22 * z, u, 24 * z, c, 0.9);
			for (let k = 0; k < ht / 6; k++) {
				let rx = x + u * 2 + Math.floor((r() * (width / u - 4)) / 4) * 4 * u,
					ry = y + Math.floor((r() * ht) / 6) * 6;
				let color = r() > 0.25 ? light : day;
				if (j && r() < ([0.08, 0.45, 0.9] as const)[mode])
					rect(rx, ry, 1.9 * u, 1.3 * u, color, 0.8);
			}
			x += width + r() * 5;
		}
	}
	// Reflections concentrate under the sun or moon.
	rect(0, base, W, H - base, url('water'));
	for (let i = 0; i < 1600; i++) {
		let t = r() ** 1.5,
			x = r() * W,
			y = base + t * (H - base),
			l = (2 + r() * 28) * u * (0.3 + t),
			g = Math.abs(x - sx) < span * (0.035 + t * 0.16);
		if (g || i % 3 === 0)
			rect(x, y, l, (0.5 + 1.8 * t) * u, g ? day : i % 2 ? ink : rim, g ? 0.5 : 0.2);
	}
	a += '<g class="tide">';
	for (let i = 0; i < 145; i++) {
		let t = r(),
			x = sx + (r() - 0.5) * (0.06 + t * 0.34) * span;
		rect(x, base + t * (H - base) * 0.78, 3 + r() * 23 * u, 1.4 * u, day, (1 - t) * 0.85);
	}
	a += '</g>';
	// Two fans of cables connect the pylons to the road.
	const tall = Math.min(span * 0.74, H * (small ? 0.43 : phone ? 0.218 : 0.395));
	for (let x of [ax, bx]) {
		let y = deck - tall;
		for (let k = 1; k <= 18; k++)
			for (let side of [-1, 1])
				path(
					'M' +
						pt(x + side * 4 * u, y + tall * (0.06 + k * 0.015)) +
						'L' +
						pt(x + side * (0.053 + k * 0.024) * span, deck),
					ink,
					0.99 * u,
					0.8
				);
		for (let side of [-1, 1])
			path(
				'M' +
					pt(x + side * 4 * u, y) +
					'L' +
					pt(x + side * 29 * u, deck + 20 * z) +
					'H' +
					f(x + side * 14 * u) +
					'L' +
					pt(x, y + tall * 0.23) +
					'Z',
				ink
			);
		rect(x - 6 * u, y, 12 * u, tall * 0.16, ink);
		rect(x - 16 * u, deck + 20 * z, 32 * u, 6 * z, ink);
		dot(x, y - 2 * z, 2.2 * u, '#ff7163');
		dot(x, y - 2 * z, 5 * u, '#ff8062', 0.2);
	}
	for (let x = ax - span * 0.54; x > -100; x -= 69 * u) rect(x, deck, 7 * u, 27 * z, ink);
	rect(0, deck - 4 * z, W, 10 * z, ink);
	rect(0, deck - 5 * z, W, 1.5 * z, light, 0.8);
	a += '<g class="lights">';
	for (let x = 7; x < W; x += 33 * u) {
		rect(x, deck - 14 * z, 1 * u, 10 * z, ink);
		dot(x, deck - 14 * z, 1.7 * u, day);
		dot(x, deck - 14 * z, 5 * u, light, 0.15);
	}
	a += '</g>';
	for (let j = 0; j < 2; j++) {
		a += '<g class="' + (j ? 'running' : 'outbound') + '">';
		for (let k = 0; k < 24; k++) {
			let x = r() * W * 2 - W * 0.5;
			rect(x, deck - 8 * z, 4 * u, 2 * z, j ? '#ff836e' : '#fff4cc', 0.94);
			dot(x, deck - 7 * z, 3 * u, j ? '#ff6547' : '#ffffce', 0.18);
		}
		a += '</g>';
	}
	let tx = phone ? W * 0.69 : W * 0.82,
		ty = base + (H - base) * 0.54;
	a +=
		'<g transform="translate(' +
		pt(tx, ty) +
		') scale(' +
		z +
		')"><g class="boat"><path d="M-39 0L-22 9H22L34 0L-10 2Z M-9 0V-11H14V0Z" fill="' +
		ink +
		'"/><path d="M0 0V-31L20 -4M0 -24L-27 0" fill="none" stroke="' +
		ink +
		'" stroke-width="1.4"/><path d="M-6 -7h7m2 0h6" stroke="' +
		light +
		'" stroke-width="4"/></g></g>';
	for (let i = 0; i < 22; i++)
		rect(tx + (r() - 0.63) * 52 * z, ty + z * (12 + r() * 24), r() * 25 * z, z, ink, 0.5);
	return a + '</svg></svg>';
}
