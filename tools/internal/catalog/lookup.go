package catalog

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

type releasePlan struct {
	Country      string         `json:"country"`
	CollectionID int64          `json:"collectionId"`
	Mode         string         `json:"mode"`
	Theme        string         `json:"theme"`
	Genre        string         `json:"genre"`
	Region       string         `json:"region"`
	Version      string         `json:"version"`
	Tracks       []int          `json:"tracks"`
	Source       string         `json:"source"`
	Slug         string         `json:"slug"`
	Artist       string         `json:"artist"`
	Album        string         `json:"album"`
	Year         int            `json:"year"`
	Titles       map[int]string `json:"titles"`
	SongIDs      map[int]string `json:"songIds"`
}

var (
	countryCode = regexp.MustCompile(`^[a-z]{2}$`)
	releaseSlug = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
)

func (p releasePlan) validate() error {
	if !countryCode.MatchString(p.Country) || p.CollectionID < 1 || p.CollectionID > 999999999999999999 {
		return errors.New("country 需要两位小写地区码，collectionId 需要 1 至 18 位正整数")
	}
	if p.Source != "" && !filepath.IsLocal(p.Source) {
		return errors.New("source 需要计划所在目录内的相对路径")
	}
	if p.Slug != "" && !releaseSlug.MatchString(p.Slug) {
		return errors.New("slug 只能由小写字母、数字和分隔短横线组成")
	}
	if p.Mode != "album" && p.Mode != "singles" ||
		p.Mode == "album" && p.Tracks != nil || p.Mode == "singles" && len(p.Tracks) == 0 {
		return errors.New("mode 为 album 时省略 tracks，为 singles 时填写非空曲序数组")
	}
	if !slices.Contains([]string{"mandarin", "global", "asia", "scores"}, p.Theme) {
		return fmt.Errorf("未知主题 %q", p.Theme)
	}
	if p.suffix() == "" {
		return errors.New("version 应为录音室版、现场版、原声版或重制版")
	}
	if p.Year != 0 && (p.Year < 1000 || p.Year > 9999) {
		return errors.New("year 需要四位年份")
	}
	if !singleLine(p.Genre) || !singleLine(p.Region) {
		return errors.New("genre 和 region 必须为非空单行文本")
	}
	return nil
}

func singleLine(s string) bool {
	return validText(s) && !strings.ContainsAny(s, "\r\n\t")
}

func (p releasePlan) suffix() string {
	switch p.Version {
	case "录音室版":
		return "studio"
	case "原声版":
		return "ost"
	case "现场版":
		return "live-" + strconv.Itoa(p.Year)
	case "重制版":
		return "remaster"
	}
	return ""
}

// Only decode catalog metadata. Artwork and audio URLs never enter the candidate.
type lookupItem struct {
	WrapperType, CollectionType, Kind     string
	ArtistName, CollectionName, TrackName string
	ReleaseDate                           string
	CollectionID, TrackID                 int64
	DiscNumber, DiscCount                 int
	TrackNumber, TrackCount               int
}

func readLookup(reader io.ReadCloser) ([]byte, error) {
	defer reader.Close()
	const maxSize = 8 << 20
	raw, err := io.ReadAll(io.LimitReader(reader, maxSize+1))
	if err != nil {
		return nil, err
	}
	if len(raw) > maxSize || !utf8.Valid(raw) {
		return nil, errors.New("Lookup 应为不超过 8 MiB 的 UTF-8 JSON")
	}
	return raw, nil
}

func (p *releasePlan) decodeLookup(raw []byte) ([]lookupItem, error) {
	var response struct {
		ResultCount int
		Results     []lookupItem
	}
	if err := json.Unmarshal(bytes.TrimPrefix(raw, []byte("\ufeff")), &response); err != nil {
		return nil, err
	}
	if response.ResultCount == 0 || response.ResultCount != len(response.Results) {
		return nil, errors.New("Lookup 无结果或 resultCount 与结果数不符")
	}
	return p.selectTracks(response.Results)
}

// Select by track number, independent of the order in the response or plan.
func (p *releasePlan) selectTracks(items []lookupItem) ([]lookupItem, error) {
	var collection *lookupItem
	byNumber := make(map[int]lookupItem)
	seen := make(map[int64]bool)
	for i, item := range items {
		if item.CollectionID != p.CollectionID {
			return nil, fmt.Errorf("Lookup 第 %d 项发行版编号不匹配", i+1)
		}
		switch {
		case item.WrapperType == "collection" && item.CollectionType == "Album":
			if collection != nil || item.TrackCount < 1 {
				return nil, errors.New("专辑信息重复或曲目总数无效")
			}
			collection = &items[i]
		case item.WrapperType == "track" && item.Kind == "song":
			if item.DiscNumber > 1 || item.DiscCount > 1 {
				if p.Mode == "album" {
					return nil, errors.New("完整专辑暂只支持单碟发行版")
				}
				if item.DiscNumber > 1 {
					continue
				}
			}
			if item.TrackNumber < 1 || item.TrackID < 1 || item.TrackID > 999999999999999999 || item.DiscNumber < 0 || item.DiscCount < 0 ||
				seen[item.TrackID] || byNumber[item.TrackNumber].TrackID != 0 {
				return nil, fmt.Errorf("曲序 %d 或单曲编号 %d 无效或重复", item.TrackNumber, item.TrackID)
			}
			byNumber[item.TrackNumber] = item
			seen[item.TrackID] = true
		default:
			return nil, fmt.Errorf("Lookup 第 %d 项不是专辑或歌曲", i+1)
		}
	}
	if collection == nil {
		return nil, errors.New("缺少专辑信息")
	}
	for n, t := range byNumber {
		if n > collection.TrackCount || t.TrackCount != 0 && t.TrackCount != collection.TrackCount {
			return nil, fmt.Errorf("第 %d 首的曲序或曲目总数与专辑不符", n)
		}
	}
	if p.Year == 0 {
		date, err := time.Parse(time.RFC3339, collection.ReleaseDate)
		if err != nil {
			return nil, errors.New("发行日期无效，请核对并填写 year")
		}
		p.Year = date.Year()
		if p.Year < 1000 {
			return nil, errors.New("发行年份无效，请核对并填写 year")
		}
	}
	if p.Slug == "" {
		p.Slug = fmt.Sprintf("apple-%d", p.CollectionID)
	}
	if p.Artist == "" {
		p.Artist = strings.TrimSpace(collection.ArtistName)
	}
	if p.Album == "" {
		p.Album = strings.TrimSpace(collection.CollectionName)
	}
	if !singleLine(p.Artist) || !singleLine(p.Album) {
		return nil, errors.New("主艺人或专辑名无效")
	}
	if p.Mode == "album" {
		if len(byNumber) != collection.TrackCount {
			return nil, fmt.Errorf("完整专辑应有 %d 首，实际 %d 首", collection.TrackCount, len(byNumber))
		}
		for i := 1; i <= collection.TrackCount; i++ {
			p.Tracks = append(p.Tracks, i)
		}
	}
	slices.Sort(p.Tracks)
	var selected []lookupItem
	for i, n := range p.Tracks {
		t, ok := byNumber[n]
		if !ok || n > collection.TrackCount || i > 0 && n == p.Tracks[i-1] {
			return nil, fmt.Errorf("曲序 %d 缺失、越界或重复", n)
		}
		if title, ok := p.Titles[n]; ok {
			t.TrackName = title
		} else {
			t.TrackName = strings.TrimSpace(t.TrackName)
		}
		if !singleLine(t.TrackName) {
			return nil, fmt.Errorf("第 %d 首标题无效", n)
		}
		selected = append(selected, t)
	}
	for _, overrides := range []map[int]string{p.Titles, p.SongIDs} {
		for n, value := range overrides {
			if !slices.Contains(p.Tracks, n) || !singleLine(value) {
				return nil, fmt.Errorf("titles 或 songIds 的第 %d 首未选中或内容无效", n)
			}
		}
	}
	return selected, nil
}
