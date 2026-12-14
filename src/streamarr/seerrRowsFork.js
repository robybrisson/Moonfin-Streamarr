// streamarr-fork: the fork's Seerr Discover rows, applied over src/utils/seerrHomeRows.js —
// row titles, New Movies / New Series, and Networks ahead of Studios.
import $L from '../services/i18n';
import * as seerrApi from '../services/seerrApi';

const FORK_TITLES = {
	trending: () => $L('Trending'),
	popularTv: () => $L('Popular Series'),
	upcomingTv: () => $L('Upcoming Series'),
	genreMovies: () => $L('Movie Genres'),
	genreTv: () => $L('Series Genres'),
	networks: () => $L('Networks'),
	studios: () => $L('Studios'),
};

export const forkSeerrRowConfigs = (configs) => {
	const out = configs.map((c) => (FORK_TITLES[c.id] ? {...c, title: FORK_TITLES[c.id]()} : c));
	const at = out.findIndex((c) => c.id === 'trending');
	out.splice(at + 1, 0,
		{id: 'newMovies', title: $L('New Movies'), type: 'media', cardType: 'portrait'},
		{id: 'newTv', title: $L('New Series'), type: 'media', cardType: 'portrait'});
	// Networks before Studios.
	const n = out.findIndex((c) => c.id === 'networks');
	const s = out.findIndex((c) => c.id === 'studios');
	if (n > s && s >= 0) out.splice(s, 0, out.splice(n, 1)[0]);
	return out;
};

// A page reader for the New rows: newest first, bounded by today's date (UTC) so a
// future-dated title can't sort to the top of "new".
export const newReleasesReader = (mediaType) => (page) => {
	const today = new Date().toISOString().slice(0, 10);
	return seerrApi.discoverFiltered(mediaType, mediaType === 'movie'
		? {page, sortBy: 'primary_release_date.desc', releaseDateLte: today}
		: {page, sortBy: 'first_air_date.desc', releaseDateLte: today});
};
