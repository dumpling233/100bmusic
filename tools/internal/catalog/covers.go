package catalog

import (
	"bytes"
	"fmt"
	"os"
	"regexp"
)

type releaseKey struct {
	Artist string `json:"artist"`
	Album  string `json:"album"`
	Year   int    `json:"year"`
}

var coverReference = regexp.MustCompile(`^release(-group)?/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// Covers describe a release, never an individual song or an album's membership.
// Join after taking the SQLite snapshot and before staging any public file.
func (c *catalog) applyCovers(path string) error {
	raw, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var rows []struct {
		releaseKey
		CoverArt string `json:"coverArt"`
	}
	if err := decodeCatalogInput(bytes.TrimPrefix(raw, []byte("\ufeff")), &rows); err != nil {
		return err
	}
	if len(rows) == 0 {
		return nil
	}
	known := make(map[releaseKey]string)
	for _, r := range c.Recordings {
		known[releaseKey{r.Artist, r.Album, r.Year}] = ""
	}
	for _, a := range c.Albums {
		known[releaseKey{a.Artist, a.Title, a.Year}] = ""
	}
	for i, row := range rows {
		if !singleLine(row.Artist) || !singleLine(row.Album) || row.Year < 1000 || row.Year > 9999 {
			return fmt.Errorf("第 %d 项的 artist、album 或 year 无效", i+1)
		}
		if !coverReference.MatchString(row.CoverArt) {
			return fmt.Errorf("第 %d 项 coverArt 需要小写 release/<uuid> 或 release-group/<uuid>", i+1)
		}
		existing, ok := known[row.releaseKey]
		if !ok {
			return fmt.Errorf("第 %d 项对应未知发行版 %s《%s》(%d)", i+1, row.Artist, row.Album, row.Year)
		}
		if existing != "" {
			if existing != row.CoverArt {
				return fmt.Errorf("第 %d 项与同一发行版的封面编号冲突", i+1)
			}
			return fmt.Errorf("第 %d 项发行版重复", i+1)
		}
		known[row.releaseKey] = row.CoverArt
	}
	for i, r := range c.Recordings {
		c.Recordings[i].CoverArt = known[releaseKey{r.Artist, r.Album, r.Year}]
	}
	for i, a := range c.Albums {
		c.Albums[i].CoverArt = known[releaseKey{a.Artist, a.Title, a.Year}]
	}
	return nil
}
