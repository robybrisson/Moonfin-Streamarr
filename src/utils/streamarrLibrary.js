// The Streamarr library is a real Jellyfin library — the web picker on PC reads it — but it must
// never appear in Moonfin: not in the nav, not in Home rows. The Views DTO the app reads
// (GET /Users/{id}/Views) carries no Locations (null) and its Path is only
// /config/root/default/<Name>, so the library can't be told apart by path. Name, or the known
// ItemId (verified live Dec 11, 2026), is the identification available.
export const STREAMARR_LIBRARY_ID = 'c566a7c42c57de3fa66e2c3fe641b8e3'

export const isStreamarrLibrary = (lib) => {
	if (!lib) return false
	if (lib.Id === STREAMARR_LIBRARY_ID) return true
	return String(lib.Name || '').trim().toLowerCase() === 'streamarr'
}
