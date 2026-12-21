import { drawSkyline } from '@/utils/skyline';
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
	return new Response(drawSkyline(mode, narrow ? 390 : 1440, strip ? 300 : 820, strip), {
		headers: { 'Content-Type': 'image/svg+xml' }
	});
};
