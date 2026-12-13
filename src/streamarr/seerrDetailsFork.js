// streamarr-fork: Seerr title details refilled in the original language. Moved out of
// src/pages/Seerr/seerrOnly.js.

// TMDB only holds some titles in their original language: the default-locale
// detail comes back with no poster, date, genres or plot (Les Engagés du
// sucre). Refetch in the original language and fill the gaps.
// `fetchDetails(language)` reads the title's detail in a language (or the default).
export const fillSparseDetails = async (fetched, fetchDetails) => {
  let details = fetched
  const sparse = !details.posterPath && !details.overview && !(details.genres || []).length
  if (sparse && details.originalLanguage) {
    const localized = await fetchDetails(details.originalLanguage)
    if (localized) {
      details = { ...details }
      Object.keys(localized).forEach((k) => {
        const v = localized[k]
        if (v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)) details[k] = v
      })
    }
  }
  return details
}
