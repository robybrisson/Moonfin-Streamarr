// streamarr-fork: the Streamarr and Indiearr settings screens, spread into
// SETTINGS_SCHEMA by src/pages/Settings/settingsSchema.js. Moved out of that file.
import $L from '../services/i18n.js';
import {baseUrl as streamarrBaseUrl, configuredBaseUrl as configuredStreamarrUrl} from '../services/streamarrApi.js';

// The Streamarr address in use: the typed one, or "Auto: <derived>" from the Jellyfin host.
const streamarrInUse = (typedValue) => {
	const typed = configuredStreamarrUrl(typedValue);
	if (typed) return typed;
	const auto = streamarrBaseUrl();
	return auto ? $L('Auto: {url}').replace('{url}', auto) : $L('Auto (Jellyfin host, port 8902)');
};

export const streamarrSettingsCategories = (KIND) => [
	{
		id: 'streamarr',
		clean: true,
		icon: 'play_circle_outline',
		label: () => $L('Streamarr'),
		description: () => $L('Stream playback from Streamarr'),
		keywords: () => [$L('Streamarr'), $L('Stream'), $L('Torrent')],
		rows: [
			// The URL field itself lives in CUSTOM.streamarrPanel (screens/account.js),
			// an inputBlock with purpose 'url' saving to settings.streamarrBaseUrl,
			// mirroring CUSTOM.moonbaseAddress.
			{kind: KIND.CUSTOM, render: 'streamarrPanel'},
			{kind: KIND.INFO, id: 'streamarrBaseUrl', label: () => $L('Streamarr URL'), value: (ctx) => streamarrInUse(ctx.settings.streamarrBaseUrl), icon: 'link'}
		]
	},
	{
		id: 'indiearr',
		clean: true,
		icon: 'play_circle_outline',
		label: () => $L('Indiearr'),
		description: () => $L('Indie series merged into Discover'),
		keywords: () => [$L('Indiearr'), $L('Indie'), $L('YouTube')],
		rows: [
			{kind: KIND.CUSTOM, render: 'indiearrPanel'},
			{kind: KIND.INFO, id: 'indiearrBaseUrl', label: () => $L('Indiearr URL'), value: (ctx) => ctx.settings.indiearrBaseUrl || $L('Auto (Jellyfin host, port 8904)'), icon: 'link'}
		]
	},
];
