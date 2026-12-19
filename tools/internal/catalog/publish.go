// Package catalog builds an offline SQLite snapshot and a static web catalog.
package catalog

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"

	_ "modernc.org/sqlite"
)

type catalog struct {
	SchemaVersion int         `json:"schemaVersion"`
	Recordings    []recording `json:"recordings"`
	Albums        []album     `json:"albums"`
	Latest        []string    `json:"latest,omitempty"`
}

func snapshot(tx *sql.Tx) (catalog, error) {
	rows, err := tx.Query(`
		SELECT r.song_id, r.recording_id, r.title, r.artist, r.album,
		       r.year, r.track, r.version, group_concat(t.theme ORDER BY t.theme), coalesce(a.song_ref, ''),
		       coalesce(p.genre, ''), coalesce(p.region, ''),
		       coalesce(rt.popularity, 0), coalesce(rt.tier, '')
		FROM recordings r JOIN recording_themes t USING (recording_id)
		LEFT JOIN apple_songs a USING (recording_id)
		LEFT JOIN recording_topics p USING (recording_id)
		LEFT JOIN recording_ratings rt USING (recording_id)
		GROUP BY r.rowid ORDER BY r.rowid`)
	if err != nil {
		return catalog{}, err
	}
	defer rows.Close()
	data := catalog{SchemaVersion: 1}
	for rows.Next() {
		var r recording
		var themes string
		if err := rows.Scan(&r.SongID, &r.RecordingID, &r.Title, &r.Artist,
			&r.Album, &r.Year, &r.Track, &r.Version, &themes, &r.AppleMusic, &r.Genre, &r.Region,
			&r.Popularity, &r.Tier); err != nil {
			return catalog{}, err
		}
		r.Themes = strings.Split(themes, ",")
		data.Recordings = append(data.Recordings, r)
	}
	if err := rows.Err(); err != nil {
		return catalog{}, err
	}
	if len(data.Recordings) == 0 {
		return catalog{}, errors.New("曲库不能为空")
	}
	return data, nil
}

func validatePaths(paths ...string) error {
	seen := make(map[string]bool)
	var existing []os.FileInfo
	for _, p := range paths {
		path, err := filepath.Abs(p)
		if err != nil {
			return err
		}
		key := strings.ToLower(path)
		if seen[key] {
			return errors.New("输入、数据库和输出必须是不同文件")
		}
		seen[key] = true
		if info, err := os.Stat(path); err == nil {
			if !info.Mode().IsRegular() {
				return fmt.Errorf("%s 不是普通文件", path)
			}
			for _, other := range existing {
				if os.SameFile(info, other) {
					return errors.New("输入、数据库和输出必须是不同文件")
				}
			}
			existing = append(existing, info)
		}
	}
	return nil
}

// Windows readers may temporarily deny renames. Retry only the two sharing
// failures and never truncate or remove a working catalog to force replacement.
func replaceCatalog(staged, output string) error {
	const sharingViolation = syscall.Errno(32) // ERROR_SHARING_VIOLATION
	for delay := 25 * time.Millisecond; ; delay *= 2 {
		err := os.Rename(staged, output)
		if err == nil || runtime.GOOS != "windows" || delay > 400*time.Millisecond ||
			(!errors.Is(err, os.ErrPermission) && !errors.Is(err, sharingViolation)) {
			return err
		}
		time.Sleep(delay)
	}
}

// Publish validates album targets against the same uncommitted CSV snapshot
// that will be served. Invalid references roll back the entire import.
func Publish(input, albums, database, output string) (int, error) {
	return PublishWithOptions(input, albums, database, output, PublishOptions{})
}

// PublishWithGzip also writes a byte-for-byte gzip copy to output + ".gz".
func PublishWithGzip(input, albums, database, output string) (int, error) {
	return PublishWithOptions(input, albums, database, output, PublishOptions{Gzip: true})
}

type PublishOptions struct {
	Gzip      bool
	ShardSize int
	Latest    string
	Covers    string
}

// The release list is editorial metadata. It never changes a recording's
// identity, album membership, or original order in a shard.
func readLatest(path string, records []recording) ([]string, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var ids []string
	if err := json.Unmarshal(bytes.TrimPrefix(raw, []byte("\ufeff")), &ids); err != nil || ids == nil {
		return nil, errors.New("本期上新清单应为录音 ID 数组")
	}
	available := make(map[string]bool, len(records))
	for _, r := range records {
		available[r.RecordingID] = true
	}
	for i, id := range ids {
		if !available[id] {
			return nil, fmt.Errorf("本期上新第 %d 个录音 %q 重复或不存在", i+1, id)
		}
		delete(available, id)
	}
	return ids, nil
}

// PublishWithOptions optionally builds a v2 index and immutable detail files
// from the same validated snapshot as the complete v1 catalog.
func PublishWithOptions(input, albums, database, output string, opts PublishOptions) (int, error) {
	if opts.ShardSize < 0 {
		return 0, errors.New("-shard-size 不能为负数")
	}
	paths := []string{input, albums, database, output}
	if opts.Latest != "" {
		paths = append(paths, opts.Latest)
	}
	if opts.Covers != "" {
		paths = append(paths, opts.Covers)
	}
	if opts.Gzip {
		paths = append(paths, output+".gz")
	}
	base := strings.TrimSuffix(output, filepath.Ext(output))
	index := base + ".index.json"
	if opts.ShardSize > 0 {
		if err := checkPartsDir(base+"-parts", paths); err != nil {
			return 0, err
		}
		paths = append(paths, index)
		if opts.Gzip {
			paths = append(paths, index+".gz")
		}
	}
	if err := validatePaths(paths...); err != nil {
		return 0, err
	}
	file, err := os.Open(input)
	if err != nil {
		return 0, err
	}
	defer file.Close()
	for _, p := range []string{database, output} {
		if err := os.MkdirAll(filepath.Dir(p), 0755); err != nil {
			return 0, err
		}
	}
	db, err := sql.Open("sqlite", database)
	if err != nil {
		return 0, err
	}
	defer db.Close()
	tx, err := db.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	if err := importCSV(tx, file); err != nil {
		return 0, err
	}
	data, err := snapshot(tx)
	if err != nil {
		return 0, err
	}
	data.Albums, err = readAlbums(albums, data.Recordings)
	if err != nil {
		return 0, fmt.Errorf("专辑清单 %s 校验失败：%w", albums, err)
	}

	if opts.Latest != "" {
		data.Latest, err = readLatest(opts.Latest, data.Recordings)
		if err != nil {
			return 0, fmt.Errorf("上新清单 %s 校验失败：%w", opts.Latest, err)
		}
	}
	if opts.Covers != "" {
		if err := data.applyCovers(opts.Covers); err != nil {
			return 0, fmt.Errorf("封面清单 %s 校验失败：%w", opts.Covers, err)
		}
	}
	encoded, err := json.MarshalIndent(data, "", "  ")
	if err != nil {
		return 0, err
	}
	encoded = append(encoded, '\n')
	var files publication
	defer files.discard()
	// Install immutable data first, the v1 fallback next and the v2 index last.
	var manifest []byte
	if opts.ShardSize > 0 {
		manifest, err = files.stageShards(base+"-parts", data, opts)
		if err != nil {
			return 0, err
		}
	}
	if err := files.stage(output, encoded, opts.Gzip); err != nil {
		return 0, err
	}
	if manifest != nil {
		if err := files.stage(index, manifest, opts.Gzip); err != nil {
			return 0, err
		}
	} else if files[0].plain != "" {
		for _, sibling := range []string{index, index + ".gz"} {
			if _, err := os.Stat(sibling); !errors.Is(err, os.ErrNotExist) {
				if err != nil {
					return 0, err
				}
				return 0, fmt.Errorf("已有分片索引 %s，请加 -shard-size 一并更新", sibling)
			}
		}
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	// Keep previously published shards. A cached index can still refer to them.
	for _, file := range files {
		if err := installCatalog(file.output, file.plain, file.compressed); err != nil {
			return 0, fmt.Errorf("发布 %s 失败：%w", file.output, err)
		}
	}
	return len(data.Recordings), nil
}

type stagedFile struct {
	output, plain, compressed string
}

type publication []stagedFile

func (files *publication) stage(output string, encoded []byte, withGzip bool) error {
	plain, err := stageCatalog(output, encoded)
	if err != nil {
		return err
	}
	*files = append(*files, stagedFile{output: output, plain: plain})
	if !withGzip {
		if plain != "" {
			return checkGzipSibling(output + ".gz")
		}
		return nil
	}
	gz, err := gzipCatalog(encoded)
	if err != nil {
		return err
	}
	(*files)[len(*files)-1].compressed, err = stageCatalog(output+".gz", gz)
	return err
}

func (files *publication) discard() {
	for _, item := range *files {
		if item.plain != "" {
			os.Remove(item.plain)
		}
		if item.compressed != "" {
			os.Remove(item.compressed)
		}
	}
}

// An unchanged file must not be rewritten or trigger the dev server watcher.
func stageCatalog(output string, encoded []byte) (string, error) {
	previous, err := os.ReadFile(output)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return "", err
	}
	if bytes.Equal(previous, encoded) {
		return "", nil
	}
	// Stage on the same filesystem so readers never see truncated JSON.
	tmp, err := os.CreateTemp(filepath.Dir(output), ".catalog-*.tmp")
	if err != nil {
		return "", err
	}
	_, writeErr := tmp.Write(encoded)
	if err := errors.Join(writeErr, tmp.Close()); err != nil {
		os.Remove(tmp.Name())
		return "", err
	}
	return tmp.Name(), nil
}
