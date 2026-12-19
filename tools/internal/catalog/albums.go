package catalog

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"unicode/utf8"
)

type album struct {
	AlbumID      string   `json:"albumId"`
	Title        string   `json:"title"`
	Artist       string   `json:"artist"`
	Year         int      `json:"year"`
	TrackCount   int      `json:"trackCount"`
	RecordingIDs []string `json:"recordingIds"`
	CoverArt     string   `json:"coverArt,omitempty"`
}

func validText(value string) bool {
	return value != "" && strings.TrimSpace(value) == value && !strings.ContainsRune(value, 0)
}

func readAlbums(path string, records []recording) ([]album, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	if !utf8.Valid(raw) {
		return nil, errors.New("需要 UTF-8 编码")
	}
	var albums []album
	if err := json.Unmarshal(bytes.TrimPrefix(raw, []byte("\ufeff")), &albums); err != nil {
		return nil, err
	}
	return validateAlbums(albums, records)
}

func validateAlbums(albums []album, records []recording) ([]album, error) {
	if len(albums) == 0 {
		return nil, errors.New("至少需要一张专辑")
	}

	available := make(map[string]bool, len(records))
	for _, r := range records {
		available[r.RecordingID] = true
	}
	seen := make(map[string]bool, len(albums))
	for i, a := range albums {
		if a.CoverArt != "" {
			return nil, fmt.Errorf("专辑 %q 的 coverArt 请通过 -covers 清单配置", a.AlbumID)
		}
		if !validText(a.AlbumID) || !validText(a.Title) || !validText(a.Artist) {
			return nil, fmt.Errorf("第 %d 张专辑的 albumId、title 或 artist 为空或含首尾空白等无效字符", i+1)
		}
		if seen[a.AlbumID] {
			return nil, fmt.Errorf("专辑 ID %q 重复", a.AlbumID)
		}
		seen[a.AlbumID] = true
		if a.Year < 1000 || a.Year > 9999 {
			return nil, fmt.Errorf("专辑 %q 的 year 需要四位年份", a.AlbumID)
		}
		if a.TrackCount < 1 || a.TrackCount != len(a.RecordingIDs) {
			return nil, fmt.Errorf("专辑 %q 的 trackCount (%d) 必须为正数且与录音数 (%d) 相等", a.AlbumID, a.TrackCount, len(a.RecordingIDs))
		}

		// The ordered list, not a recording's primary release, decides membership.
		// A recording can count towards multiple albums but only once in each.
		tracks := make(map[string]bool, a.TrackCount)
		for j, id := range a.RecordingIDs {
			if !validText(id) || !available[id] {
				return nil, fmt.Errorf("专辑 %q 第 %d 首引用了无效或不存在的录音 %q", a.AlbumID, j+1, id)
			}
			if tracks[id] {
				return nil, fmt.Errorf("专辑 %q 第 %d 首重复引用录音 %q", a.AlbumID, j+1, id)
			}
			tracks[id] = true
		}
	}
	return albums, nil
}
