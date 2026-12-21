import { getPresentations } from '@/utils/presentations';
import { TOPICS } from '@/utils/topics';
import { renderCard, type SocialCard } from '@/utils/socialCard';

export function getStaticPaths() {
	const pages: Record<string, SocialCard> = {
		home: { title: 'Security after hours.', label: 'Cybersecurity' },
		about: { title: "Hi, I'm Sudhir.", label: 'About', detail: 'Mumbai, India' },
		posts: { title: 'Cybersecurity writing', label: 'Essays & notes' },
		tags: { title: 'Browse by topic', label: 'Writing' },
		presentations: { title: 'Cybersecurity talks', label: 'Presentations' },
		cyberdle: { title: 'Cyberdle', label: 'Daily puzzle', detail: 'Five letters. Six tries.' },
		imprint: { title: 'Imprint', label: 'Privacy & analytics' }
	};
	for (const topic of TOPICS) pages['tags/' + topic.slug] = { title: topic.name, label: 'Writing' };
	for (const talk of getPresentations())
		pages['presentations/' + talk.slug] = {
			title: talk.title,
			label: 'Talk',
			detail: talk.slideCount + ' slides'
		};
	return Object.entries(pages).map(([page, props]) => ({ params: { page }, props }));
}

export function GET({ props }: { props: SocialCard }) {
	return renderCard(props);
}
