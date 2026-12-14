// streamarr-fork: the fork's setting defaults and default Home rows, applied over upstream's
// in src/context/defaultSettings.js and src/utils/homeLayout.js. Kept free of platform
// imports so plain unit tests can import the defaults.

// Values the fork changes or adds.
const FORK_DEFAULTS = {
	// Surprise Me and the Seerr nav entry are off (device-local, see settingsSyncFork.js).
	showShuffleButton: false,
	showSeerrButton: false,
	// Watched state of Seerr-only seasons/episodes, synced through Moonbase.
	virtualWatched: null,
	// 10 minutes, not 90 seconds, so the screensaver doesn't interrupt browsing.
	screensaverTimeout: 600,
	// Focused cards don't grow (scrolling lagged with it on).
	cardFocusZoom: false,
	// The Still Watching prompt is off.
	stillWatchingBehavior: 'disabled',
	// The Streamarr API on the LAN, reached directly (no Moonbase proxy). Empty auto-derives
	// from the Jellyfin host on port 8902.
	streamarrBaseUrl: '',
	// Indiearr API. Empty auto-derives from the Jellyfin host on port 8904.
	indiearrBaseUrl: '',
};

export const withForkDefaults = (defaults) => ({...defaults, ...FORK_DEFAULTS});

// The Seerr Discover rows Home shows by default, plus New Movies / New Series after Trending.
const FORK_ENABLED_ROWS = [
	'seerr_trending', 'seerr_popular_movies', 'seerr_popular_series', 'seerr_upcoming_movies', 'seerr_upcoming_series',
	'seerr_movie_genres', 'seerr_series_genres', 'seerr_studios', 'seerr_networks',
];
const FORK_NEW_ROWS = [
	{id: 'seerr_new_movies', name: 'New Movies', enabled: true, order: 37.1},
	{id: 'seerr_new_series', name: 'New Series', enabled: true, order: 37.2},
];

export const forkDefaultHomeRows = (rows) => {
	const out = rows.map((row) => (FORK_ENABLED_ROWS.indexOf(row.id) >= 0 ? {...row, enabled: true} : row));
	if (!out.some((row) => row.id === 'seerr_new_movies')) {
		const at = out.findIndex((row) => row.id === 'seerr_trending');
		out.splice(at >= 0 ? at + 1 : out.length, 0, ...FORK_NEW_ROWS);
	}
	return out;
};
