package catalog

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

type indexEntry struct {
	RecordingID string   `json:"recordingId"`
	SongID      string   `json:"songId"`
	Themes      []string `json:"themes"`
	Artist      string   `json:"artist"`
	Year        int      `json:"year"`
	Genre       string   `json:"genre,omitempty"`
	Region      string   `json:"region,omitempty"`
	Popularity  int      `json:"popularity,omitempty"`
	Tier        string   `json:"tier,omitempty"`
}

type shardInfo struct {
	Hash  string `json:"hash"`
	Count int    `json:"count"`
}

type shardIndex struct {
	SchemaVersion int          `json:"schemaVersion"`
	Entries       []indexEntry `json:"entries"`
	Albums        []album      `json:"albums"`
	Latest        []string     `json:"latest,omitempty"`
	Shards        []shardInfo  `json:"shards"`
	SearchHash    string       `json:"searchHash"`
}

type shard struct {
	SchemaVersion int         `json:"schemaVersion"`
	Recordings    []recording `json:"recordings"`
}

func checkPartsDir(dir string, reserved []string) error {
	// Hash-derived filenames are reserved for public details. Never allow
	// replacement of an input, SQLite snapshot or the complete catalog.
	root, err := filepath.Abs(dir)
	if err != nil {
		return err
	}
	for _, path := range reserved {
		full, err := filepath.Abs(path)
		if err != nil {
			return err
		}
		if strings.EqualFold(root, full) || strings.EqualFold(root, filepath.Dir(full)) {
			return fmt.Errorf("分片目录 %s 不可存放曲库输入或数据库", dir)
		}
	}
	return nil
}

// Hash the exact compact bytes before compression. No trailing newline means
// Git cannot change their digest by converting LF to CRLF at checkout.
func (files *publication) stagePart(dir string, data any, withGzip bool) (string, error) {
	raw, err := json.Marshal(data)
	if err != nil {
		return "", err
	}
	hash := fmt.Sprintf("%x", sha256.Sum256(raw))
	return hash, files.stage(filepath.Join(dir, hash+".json"), raw, withGzip)
}

func (files *publication) stageShards(dir string, data catalog, opts PublishOptions) ([]byte, error) {
	if err := os.MkdirAll(dir, 0755); err != nil {
		return nil, err
	}

	manifest := shardIndex{
		SchemaVersion: 2,
		Entries:       make([]indexEntry, 0, len(data.Recordings)),
		Albums:        data.Albums,
		Latest:        data.Latest,
	}
	search := make([][3]string, 0, len(data.Recordings))
	for chunk := range slices.Chunk(data.Recordings, opts.ShardSize) {
		hash, err := files.stagePart(dir, shard{SchemaVersion: 1, Recordings: chunk}, opts.Gzip)
		if err != nil {
			return nil, err
		}
		manifest.Shards = append(manifest.Shards, shardInfo{Hash: hash, Count: len(chunk)})
		for _, r := range chunk {
			search = append(search, [3]string{r.Title, r.Album, r.Version})
			manifest.Entries = append(manifest.Entries, indexEntry{
				RecordingID: r.RecordingID, SongID: r.SongID, Themes: r.Themes,
				Artist: r.Artist, Year: r.Year, Genre: r.Genre, Region: r.Region,
				Popularity: r.Popularity, Tier: r.Tier,
			})
		}
	}

	searchHash, err := files.stagePart(dir, search, opts.Gzip)
	if err != nil {
		return nil, err
	}
	manifest.SearchHash = searchHash

	return json.Marshal(manifest)
}
