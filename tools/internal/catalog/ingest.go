package catalog

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
)

// IngestStats counts unique additions, including links to existing recordings.
type IngestStats struct {
	NewSongs, NewRecordings, NewAlbums, Reused, NewThemes int
	Fetched, CacheHits                                    int
}

type candidate struct {
	rows     [][]string
	albums   []album
	latest   []string
	tracks   map[string]recording
	appleIDs map[string]string
	songs    map[string][]string
	names    map[[2]string][]string
	themes   map[[2]string]bool
	sources  strings.Builder
	stats    IngestStats
}

func nameKey(r recording) [2]string {
	normalize := func(value string) string {
		return strings.ToLower(strings.Join(strings.Fields(value), " "))
	}
	return [2]string{normalize(r.Artist), normalize(r.Title)}
}

func (c *candidate) index(r recording, theme string) error {
	c.themes[[2]string{r.RecordingID, theme}] = true
	if old, ok := c.tracks[r.RecordingID]; ok {
		if !slices.Equal(old.row(theme), r.row(theme)) {
			return fmt.Errorf("录音 %q 的元数据冲突", r.RecordingID)
		}
		return nil
	}
	c.tracks[r.RecordingID] = r
	c.songs[r.SongID] = append(c.songs[r.SongID], r.RecordingID)
	key := nameKey(r)
	if !slices.Contains(c.names[key], r.SongID) {
		c.names[key] = append(c.names[key], r.SongID)
	}
	if _, id, ok := strings.Cut(r.AppleMusic, "/"); ok {
		if old := c.appleIDs[id]; old != "" && old != r.RecordingID {
			return fmt.Errorf("Apple Music 单曲编号 %s 关联多条录音", id)
		}
		c.appleIDs[id] = r.RecordingID
	}
	return nil
}

func readBase(input, albums string) (*candidate, error) {
	file, err := os.Open(input)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	rows, err := csv.NewReader(file).ReadAll()
	if err != nil {
		return nil, err
	}
	if len(rows) < 2 {
		return nil, errors.New("曲库为空")
	}
	rows[0][0] = strings.TrimPrefix(rows[0][0], "\ufeff")
	if !slices.Equal(rows[0], withTopics) {
		return nil, errors.New("扩库需要包含 appleMusic、genre 和 region 的十二列 CSV")
	}
	c := &candidate{
		latest: []string{},
		rows:   rows, tracks: make(map[string]recording), appleIDs: make(map[string]string),
		songs: make(map[string][]string), names: make(map[[2]string][]string), themes: make(map[[2]string]bool),
	}
	records := make([]recording, 0, len(rows)-1)
	for i, row := range rows[1:] {
		r, theme, err := parseRow(row)
		if err != nil {
			return nil, fmt.Errorf("原曲库第 %d 条录音无效：%w", i+1, err)
		}
		if err := c.index(r, theme); err != nil {
			return nil, err
		}
		records = append(records, r)
	}
	c.albums, err = readAlbums(albums, records)
	return c, err
}

func (r recording) row(theme string) []string {
	return []string{r.SongID, r.RecordingID, r.Title, r.Artist, r.Album, strconv.Itoa(r.Year),
		strconv.Itoa(r.Track), r.Version, theme, r.AppleMusic, r.Genre, r.Region}
}

func (c *candidate) addTrack(p releasePlan, t lookupItem) (string, error) {
	id := strconv.FormatInt(t.TrackID, 10)
	r := recording{
		Title: t.TrackName, Artist: p.Artist, Album: p.Album, Year: p.Year, Track: t.TrackNumber,
		Version: p.Version, AppleMusic: p.Country + "/" + id, Genre: p.Genre, Region: p.Region,
	}
	link := p.SongIDs[r.Track]
	if existing, ok := c.tracks[c.appleIDs[id]]; ok {
		// Region variants keep the original playback link and internal IDs.
		r.SongID, r.RecordingID, r.AppleMusic = existing.SongID, existing.RecordingID, existing.AppleMusic
		if link != "" && link != r.SongID || !slices.Equal(r.row(p.Theme), existing.row(p.Theme)) {
			return "", fmt.Errorf("Apple Music 编号 %s 与已有录音 %q 元数据冲突", id, existing.RecordingID)
		}
		c.stats.Reused++
		if c.themes[[2]string{r.RecordingID, p.Theme}] {
			return r.RecordingID, nil
		}
		c.stats.NewThemes++
	} else {
		if link != "" {
			if !slices.Contains(c.names[nameKey(r)], link) {
				return "", fmt.Errorf("songIds 指定的 %q 不存在或艺人、标题不匹配", link)
			}
			r.SongID = link
			for _, recordingID := range c.songs[link] {
				other := c.tracks[recordingID]
				if other.Version == r.Version && (r.Version != "现场版" || other.Year == r.Year) {
					return "", fmt.Errorf("歌曲 %q 已有相同版本 %q，请核对单曲编号", link, r.Version)
				}
			}
		} else {
			if old := c.names[nameKey(r)]; len(old) > 0 {
				return "", fmt.Errorf("同艺人同名歌曲已存在，若为不同录音请在 songIds 指定核对后的歌曲编号，候选 %q", old)
			}
			r.SongID = fmt.Sprintf("%s-%02d", p.Slug, t.TrackNumber)
			if _, ok := c.songs[r.SongID]; ok {
				return "", fmt.Errorf("歌曲编号 %q 冲突，请核对 slug", r.SongID)
			}
			c.stats.NewSongs++
		}
		r.RecordingID = r.SongID + "-" + p.suffix()
		if _, ok := c.tracks[r.RecordingID]; ok {
			return "", fmt.Errorf("录音编号 %q 冲突", r.RecordingID)
		}
		c.stats.NewRecordings++
		c.latest = append(c.latest, r.RecordingID)
	}
	c.rows = append(c.rows, r.row(p.Theme))
	return r.RecordingID, c.index(r, p.Theme)
}

func (c *candidate) addRelease(p releasePlan, tracks []lookupItem) error {
	var ids []string
	for _, t := range tracks {
		id, err := c.addTrack(p, t)
		if err != nil {
			return fmt.Errorf("第 %d 首 %q：%w", t.TrackNumber, t.TrackName, err)
		}
		ids = append(ids, id)
	}
	albumID := "精选"
	if p.Mode == "album" {
		albumID = p.Slug + "-" + strconv.Itoa(p.Year)
		found := false
		for _, old := range c.albums {
			same := old.Artist == p.Artist && old.Title == p.Album && old.Year == p.Year
			if old.AlbumID == albumID || same {
				if !same || !slices.Equal(old.RecordingIDs, ids) {
					return fmt.Errorf("与专辑 %q 的资料或曲序冲突", old.AlbumID)
				}
				found, albumID = true, old.AlbumID
				break
			}
		}
		if !found {
			c.albums = append(c.albums, album{AlbumID: albumID, Title: p.Album, Artist: p.Artist,
				Year: p.Year, TrackCount: len(ids), RecordingIDs: ids})
			c.stats.NewAlbums++
		}
	}
	fmt.Fprintf(&c.sources, "\n- %s《%s》 (%d) · %s · [%s/%d](https://music.apple.com/%s/album/%d) · %s · %s · 曲序 %v\n  - %s\n",
		p.Artist, p.Album, p.Year, albumID, p.Country, p.CollectionID, p.Country, p.CollectionID,
		p.Theme, p.Version, p.Tracks, strings.Join(ids, "、"))
	return nil
}

func readPlan(path string) ([]releasePlan, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var plan struct {
		Releases []releasePlan `json:"releases"`
	}
	if err := decodeCatalogInput(bytes.TrimPrefix(raw, []byte("\ufeff")), &plan); err != nil {
		return nil, err
	}
	if len(plan.Releases) == 0 {
		return nil, errors.New("releases 不能为空")
	}
	for i, release := range plan.Releases {
		if err := release.validate(); err != nil {
			return nil, fmt.Errorf("计划第 %d 项：%w", i+1, err)
		}
	}
	return plan.Releases, nil
}

// Ingest prepares a complete catalog for review, never publishing to the site.
func Ingest(plan, input, albums, out string) (IngestStats, error) {
	return IngestWithOptions(plan, input, albums, out, IngestOptions{})
}

// IngestWithOptions optionally checkpoints valid Lookup responses independently
// of the candidate, so a later failure never invalidates earlier downloads.
func IngestWithOptions(plan, input, albums, out string, opts IngestOptions) (IngestStats, error) {
	client := lookupClient{opts: opts, http: &http.Client{
		Timeout: 15 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}}
	return client.ingest(plan, input, albums, out)
}

func (client *lookupClient) ingest(plan, input, albums, out string) (IngestStats, error) {
	releases, err := readPlan(plan)
	if err != nil {
		return IngestStats{}, err
	}
	if err := client.opts.validate(releases, plan, input, albums, out); err != nil {
		return IngestStats{}, err
	}
	c, err := readBase(input, albums)
	if err != nil {
		return IngestStats{}, err
	}
	c.sources.WriteString("# 曲库候选来源\n\n以下仅列本批发行版。曲目来自 Apple iTunes Lookup，专题、版本与分类由策划指定。发布前请核对标题、曲序和版本。\n")
	for i, release := range releases {
		tracks, err := client.load(filepath.Dir(plan), &release)
		if err == nil {
			err = c.addRelease(release, tracks)
		}
		if err != nil {
			return IngestStats{}, fmt.Errorf("计划第 %d 项 %s/%d：%w", i+1, release.Country, release.CollectionID, err)
		}
	}
	c.stats.CacheHits, c.stats.Fetched = client.cacheHits, client.fetched
	out = filepath.Clean(out)
	verifySelf := len(c.latest) == 0 && filepath.Clean(input) == filepath.Join(out, "recordings.csv") &&
		filepath.Clean(albums) == filepath.Join(out, "albums.json")
	return c.stats, c.write(out, verifySelf)
}

// Build and validate in a sibling temporary directory, then install once.
// A rerun may reuse identical output but never replace another candidate.
func (c *candidate) write(out string, verifySelf bool) error {
	var csvData bytes.Buffer
	if err := csv.NewWriter(&csvData).WriteAll(c.rows); err != nil {
		return err
	}
	albums, err := json.MarshalIndent(c.albums, "", "  ")
	if err != nil {
		return err
	}
	review, err := json.MarshalIndent(c.review(), "", "  ")
	if err != nil {
		return err
	}
	latest, err := json.MarshalIndent(c.latest, "", "  ")
	if err != nil {
		return err
	}
	files := map[string][]byte{
		"recordings.csv": csvData.Bytes(), "albums.json": append(albums, '\n'), "SOURCES.md": []byte(c.sources.String()),
		"review.json": append(review, '\n'),
		"latest.json": append(latest, '\n'),
	}
	if err := os.MkdirAll(filepath.Dir(out), 0755); err != nil {
		return err
	}
	tmp, err := os.MkdirTemp(filepath.Dir(out), ".ingest-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	dir := filepath.Join(tmp, "candidate")
	if err := os.Mkdir(dir, 0755); err != nil {
		return err
	}
	for name, data := range files {
		if err := os.WriteFile(filepath.Join(dir, name), data, 0644); err != nil {
			return err
		}
	}
	if _, err := Publish(filepath.Join(dir, "recordings.csv"), filepath.Join(dir, "albums.json"),
		filepath.Join(tmp, "catalog.db"), filepath.Join(tmp, "catalog.json")); err != nil {
		return fmt.Errorf("候选发布校验失败：%w", err)
	}
	if _, err := os.Lstat(out); errors.Is(err, os.ErrNotExist) {
		return os.Rename(dir, out)
	} else if err != nil {
		return err
	}
	for name, data := range files {
		old, err := os.ReadFile(filepath.Join(out, name))
		// Verifying a candidate against itself must preserve the original
		// batch's additions. A new destination always gets the current delta.
		if verifySelf && name == "latest.json" && err == nil && c.validLatest(old) {
			continue
		}
		if err != nil || !bytes.Equal(old, data) {
			return fmt.Errorf("目录 %q 已存在且内容不同，请选择新目录", out)
		}
	}
	return nil
}
