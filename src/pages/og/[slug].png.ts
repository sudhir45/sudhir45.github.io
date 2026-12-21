import { getAllPosts } from '@/utils/posts';
import { longDate } from '@/utils/editorial';
import { renderCard, type SocialCard } from '@/utils/socialCard';

export async function getStaticPaths() {
	return (await getAllPosts()).map(({ slug, data }) => ({
		params: { slug },
		props: { title: data.title, label: data.tags[0] ?? 'Essay', detail: longDate(data.pubDate) }
	}));
}

export function GET({ props }: { props: SocialCard }) {
	return renderCard(props);
}
