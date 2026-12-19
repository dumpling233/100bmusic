package catalog

import "encoding/json"

func (c *candidate) validLatest(data []byte) bool {
	var ids []string
	if json.Unmarshal(data, &ids) != nil || ids == nil {
		return false
	}
	seen := make(map[string]bool)
	for _, id := range ids {
		if _, ok := c.tracks[id]; !ok || seen[id] {
			return false
		}
		seen[id] = true
	}
	return true
}

// The review describes the merged catalog, so replaying a batch on its own
// output produces the same files even if every track is now a cache hit.
type candidateReview struct {
	Songs       int                 `json:"songs"`
	Recordings  int                 `json:"recordings"`
	Albums      int                 `json:"albums"`
	AlbumSongs  int                 `json:"albumSongs"`
	SingleSongs int                 `json:"singleSongs"`
	ThemeSongs  map[string]int      `json:"themeSongs"`
	Versions    map[string][]string `json:"versions"`
}

func (c *candidate) review() candidateReview {
	review := candidateReview{
		Songs: len(c.songs), Recordings: len(c.tracks), Albums: len(c.albums),
		ThemeSongs: map[string]int{"mandarin": 0, "asia": 0, "global": 0, "scores": 0},
		Versions:   make(map[string][]string),
	}
	for song, ids := range c.songs {
		if len(ids) > 1 {
			review.Versions[song] = ids
		}
	}
	albumSongs := make(map[string]bool)
	for _, album := range c.albums {
		for _, id := range album.RecordingIDs {
			albumSongs[c.tracks[id].SongID] = true
		}
	}
	review.AlbumSongs = len(albumSongs)
	review.SingleSongs = review.Songs - review.AlbumSongs
	seen := make(map[[2]string]bool)
	for link := range c.themes {
		song, theme := c.tracks[link[0]].SongID, link[1]
		key := [2]string{song, theme}
		if !seen[key] {
			seen[key] = true
			review.ThemeSongs[theme]++
		}
	}
	return review
}
