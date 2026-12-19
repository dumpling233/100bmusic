package catalog

import (
	"database/sql"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

var columns = []string{"songId", "recordingId", "title", "artist", "album", "year", "track", "version", "theme"}
var withApple = append(slices.Clone(columns), "appleMusic")
var withTopics = append(slices.Clone(withApple), "genre", "region")
var withRating = append(slices.Clone(withTopics), "popularity", "tier")
var validTiers = []string{"N", "UC", "R", "SR", "SSR", "UR", "SP", "SSP", "SEC"}
var appleSong = regexp.MustCompile(`^[a-z]{2}/[1-9][0-9]{0,17}$`)

type recording struct {
	SongID      string   `json:"songId"`
	RecordingID string   `json:"recordingId"`
	Title       string   `json:"title"`
	Artist      string   `json:"artist"`
	Album       string   `json:"album"`
	Year        int      `json:"year"`
	Track       int      `json:"track"`
	Version     string   `json:"version"`
	Themes      []string `json:"themes"`
	AppleMusic  string   `json:"appleMusic,omitempty"`
	Genre       string   `json:"genre,omitempty"`
	Region      string   `json:"region,omitempty"`
	CoverArt    string   `json:"coverArt,omitempty"`
	Popularity  int      `json:"popularity,omitempty"`
	Tier        string   `json:"tier,omitempty"`
}

func parseRow(fields []string) (recording, string, error) {
	var song, genre, region, tier string
	var popularity int
	if len(fields) == len(withRating) {
		popVal, err := strconv.Atoi(strings.TrimSpace(fields[12]))
		if err != nil || popVal < 1 || popVal > 200 {
			return recording{}, "", errors.New("popularity 需要 1 到 200 的整数")
		}
		tier = strings.TrimSpace(fields[13])
		if !slices.Contains(validTiers, tier) {
			return recording{}, "", fmt.Errorf("未知稀有度等级 %q", tier)
		}
		popularity = popVal
	}
	if len(fields) >= len(withTopics) {
		genre = strings.TrimSpace(fields[10])
		region = strings.TrimSpace(fields[11])
		if !validText(genre) || !validText(region) || !utf8.ValidString(genre+region) ||
			strings.ContainsAny(genre+region, "\r\n\t") {
			return recording{}, "", errors.New("genre 和 region 必须同时是有效的非空单行文本")
		}
	}
	if len(fields) >= len(withApple) {
		song = strings.TrimSpace(fields[len(columns)])
		if song != "" && !appleSong.MatchString(song) {
			return recording{}, "", errors.New("appleMusic 需要两位小写地区码和正整数歌曲 ID，例如 tw/535824738")
		}
	}
	for i, value := range fields[:len(columns)] {
		fields[i] = strings.TrimSpace(value)
		if fields[i] == "" || !utf8.ValidString(value) || strings.ContainsRune(value, 0) {
			return recording{}, "", fmt.Errorf("%s 为空或含有无效字符", columns[i])
		}
	}
	year, err := strconv.Atoi(fields[5])
	if err != nil || year < 1000 || year > 9999 {
		return recording{}, "", errors.New("year 需要四位年份")
	}
	track, err := strconv.Atoi(fields[6])
	if err != nil || track <= 0 {
		return recording{}, "", errors.New("track 需要正整数")
	}
	theme := fields[8]
	switch theme {
	case "mandarin", "global", "asia", "scores":
	default:
		return recording{}, "", fmt.Errorf("未知主题 %q", theme)
	}
	return recording{
		SongID: fields[0], RecordingID: fields[1], Title: fields[2],
		Artist: fields[3], Album: fields[4], Year: year, Track: track, Version: fields[7], AppleMusic: song,
		Genre: genre, Region: region, Popularity: popularity, Tier: tier,
	}, theme, nil
}

// Each file is a complete snapshot. The surrounding transaction also protects
// the previous catalog if a malformed row is encountered late in the file.
func importCSV(tx *sql.Tx, input io.Reader) error {
	reader := csv.NewReader(input)
	header, err := reader.Read()
	if err != nil {
		return fmt.Errorf("读取 CSV 表头失败：%w", err)
	}
	header[0] = strings.TrimPrefix(header[0], "\ufeff")
	if !slices.Equal(header, columns) && !slices.Equal(header, withApple) && !slices.Equal(header, withTopics) && !slices.Equal(header, withRating) {
		return fmt.Errorf("CSV 表头应为 %s，可在末尾增加 appleMusic、genre,region 或 popularity,tier", strings.Join(columns, ","))
	}
	if _, err = tx.Exec(`
		CREATE TABLE IF NOT EXISTS recordings (
			recording_id TEXT PRIMARY KEY, song_id TEXT NOT NULL,
			title TEXT NOT NULL, artist TEXT NOT NULL, album TEXT NOT NULL,
			year INTEGER NOT NULL, track INTEGER NOT NULL, version TEXT NOT NULL
		);
		CREATE TABLE IF NOT EXISTS recording_themes (
			recording_id TEXT NOT NULL REFERENCES recordings(recording_id),
			theme TEXT NOT NULL, PRIMARY KEY(recording_id, theme)
		);
		CREATE TABLE IF NOT EXISTS apple_songs (
			recording_id TEXT PRIMARY KEY REFERENCES recordings(recording_id),
			song_ref TEXT NOT NULL UNIQUE
		);
		CREATE TABLE IF NOT EXISTS recording_topics (
			recording_id TEXT PRIMARY KEY REFERENCES recordings(recording_id),
			genre TEXT NOT NULL, region TEXT NOT NULL
		);
		CREATE TABLE IF NOT EXISTS recording_ratings (
			recording_id TEXT PRIMARY KEY REFERENCES recordings(recording_id),
			popularity INTEGER NOT NULL, tier TEXT NOT NULL
		);
		DELETE FROM recording_ratings;
		DELETE FROM recording_topics;
		DELETE FROM apple_songs;
		DELETE FROM recording_themes;
		DELETE FROM recordings;
	`); err != nil {
		return err
	}

	insert, err := tx.Prepare(`INSERT INTO recordings
		(recording_id, song_id, title, artist, album, year, track, version)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(recording_id) DO NOTHING`)
	if err != nil {
		return err
	}
	defer insert.Close()

	link, err := tx.Prepare(`INSERT INTO recording_themes (recording_id, theme)
		VALUES (?, ?) ON CONFLICT(recording_id, theme) DO NOTHING`)
	if err != nil {
		return err
	}
	defer link.Close()

	for {
		fields, err := reader.Read()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		line, _ := reader.FieldPos(0)
		r, theme, err := parseRow(fields)
		if err != nil {
			return fmt.Errorf("CSV 第 %d 行：%w", line, err)
		}

		values := []any{r.RecordingID, r.SongID, r.Title, r.Artist, r.Album, r.Year, r.Track, r.Version}
		result, err := insert.Exec(values...)
		if err != nil {
			return err
		}
		count, err := result.RowsAffected()
		if err != nil {
			return err
		}
		if count == 1 && r.AppleMusic != "" {
			if _, err := tx.Exec("INSERT INTO apple_songs (recording_id, song_ref) VALUES (?, ?)", r.RecordingID, r.AppleMusic); err != nil {
				return fmt.Errorf("CSV 第 %d 行：无法保存 Apple Music 编号 %q，请检查是否重复：%w", line, r.AppleMusic, err)
			}
		}
		if count == 1 && r.Genre != "" {
			if _, err := tx.Exec("INSERT INTO recording_topics (recording_id, genre, region) VALUES (?, ?, ?)", r.RecordingID, r.Genre, r.Region); err != nil {
				return fmt.Errorf("CSV 第 %d 行：写入分类失败：%w", line, err)
			}
		}
		if count == 1 && r.Tier != "" {
			if _, err := tx.Exec("INSERT INTO recording_ratings (recording_id, popularity, tier) VALUES (?, ?, ?)", r.RecordingID, r.Popularity, r.Tier); err != nil {
				return fmt.Errorf("CSV 第 %d 行：写入热度评级失败：%w", line, err)
			}
		}
		if count == 0 {
			// A duplicate may add another theme, but must not silently change the recording.
			var same bool
			err = tx.QueryRow(`SELECT EXISTS (SELECT 1 FROM recordings
				LEFT JOIN apple_songs USING (recording_id)
				LEFT JOIN recording_topics USING (recording_id)
				LEFT JOIN recording_ratings USING (recording_id) WHERE
				recording_id = ? AND song_id = ? AND title = ? AND artist = ? AND album = ?
				AND year = ? AND track = ? AND version = ? AND coalesce(song_ref, '') = ?
				AND coalesce(genre, '') = ? AND coalesce(region, '') = ?
				AND coalesce(popularity, 0) = ? AND coalesce(tier, '') = ?)`,
				append(values, r.AppleMusic, r.Genre, r.Region, r.Popularity, r.Tier)...).Scan(&same)
			if err != nil {
				return err
			}
			if !same {
				return fmt.Errorf("CSV 第 %d 行：录音 %q 与前面的记录冲突", line, r.RecordingID)
			}
		}
		if _, err := link.Exec(r.RecordingID, theme); err != nil {
			return err
		}
	}
}
