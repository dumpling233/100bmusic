package catalog

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

type shardFixture struct {
	in, albums, db, out, index, parts string
}

func setupShards(t *testing.T) shardFixture {
	t.Helper()
	dir := t.TempDir()
	f := shardFixture{
		in: filepath.Join(dir, "tracks.csv"), albums: filepath.Join(dir, "albums.json"),
		db: filepath.Join(dir, "catalog.db"), out: filepath.Join(dir, "catalog.json"),
		index: filepath.Join(dir, "catalog.index.json"), parts: filepath.Join(dir, "catalog-parts"),
	}
	writeInput(t, f.in, header+studio+live)
	writeInput(t, f.albums, "["+studioAlbum+"]")
	return f
}

func (f shardFixture) publish(t *testing.T, size int, gzip bool) shardIndex {
	t.Helper()
	n, err := PublishWithOptions(f.in, f.albums, f.db, f.out, PublishOptions{ShardSize: size, Gzip: gzip})
	if err != nil {
		t.Fatal(err)
	}
	var index shardIndex
	if err := json.Unmarshal(readOutput(t, f.index), &index); err != nil {
		t.Fatal(err)
	}
	if index.SchemaVersion != 2 || n != len(index.Entries) {
		t.Fatalf("invalid index %d with %d/%d entries", index.SchemaVersion, len(index.Entries), n)
	}
	return index
}

func (f shardFixture) verifyPart(t *testing.T, hash string, dest any) {
	t.Helper()
	path := filepath.Join(f.parts, hash+".json")
	checkGzipOutput(t, path)
	raw := readOutput(t, path)
	if fmt.Sprintf("%x", sha256.Sum256(raw)) != hash {
		t.Fatal("part URL is not the SHA256 of uncompressed bytes")
	}
	if err := json.Unmarshal(raw, dest); err != nil {
		t.Fatal(err)
	}
}

func TestLatestChangesOnlyManifestAndFullCatalog(t *testing.T) {
	f := setupShards(t)
	previous := f.publish(t, 1, true)
	path := filepath.Join(filepath.Dir(f.in), "latest.json")
	publish := func() error {
		_, err := PublishWithOptions(f.in, f.albums, f.db, f.out, PublishOptions{ShardSize: 1, Gzip: true, Latest: path})
		return err
	}
	writeInput(t, path, `["sun-live"]`)
	if err := publish(); err != nil {
		t.Fatal(err)
	}
	var index shardIndex
	var full catalog
	raw, all := readOutput(t, f.index), readOutput(t, f.out)
	if json.Unmarshal(raw, &index) != nil || json.Unmarshal(all, &full) != nil ||
		!reflect.DeepEqual(index.Latest, []string{"sun-live"}) || !reflect.DeepEqual(index.Latest, full.Latest) ||
		!reflect.DeepEqual(index.Shards, previous.Shards) || index.SearchHash != previous.SearchHash {
		t.Fatal("上新清单版本不一致或导致分片变更")
	}
	for _, bad := range []string{`["sun-live","sun-live"]`, `["missing"]`, `null`, `[1]`} {
		writeInput(t, path, bad)
		if publish() == nil || !bytes.Equal(raw, readOutput(t, f.index)) || !bytes.Equal(all, readOutput(t, f.out)) {
			t.Fatalf("错误清单 %s 不能替换已发布文件", bad)
		}
	}
	writeInput(t, path, "[]")
	if err := publish(); err != nil || bytes.Contains(readOutput(t, f.index), []byte(`"latest"`)) {
		t.Fatalf("清空上新清单失败: %v", err)
	}
}

func TestShardedReleaseMatchesFullCatalog(t *testing.T) {
	f := setupShards(t)
	names := strings.TrimSpace(header) + ",appleMusic,genre,region\n"
	one := strings.TrimSpace(studio) + ",cn/535824738,流行,华语\n"
	two := strings.TrimSpace(live) + ",cn/535913714,流行,华语\n"
	third := "last,last-studio,远方,歌手,其他专辑,2012,1,录音室版,global,us/1000,摇滚,北美\n"
	writeInput(t, f.in, names+one+two+strings.Replace(one, "mandarin", "asia", 1)+third)

	index := f.publish(t, 2, true)
	checkGzipOutput(t, f.out)
	checkGzipOutput(t, f.index)
	var full catalog
	if err := json.Unmarshal(readOutput(t, f.out), &full); err != nil {
		t.Fatal(err)
	}
	if len(index.Shards) != 2 || index.Shards[0].Count != 2 || index.Shards[1].Count != 1 ||
		!reflect.DeepEqual(index.Albums, full.Albums) {
		t.Fatalf("invalid shard ranges or album order: %+v", index)
	}
	// Keep large display fields out of the bootstrap index.
	for _, field := range []string{`"appleMusic":`, `"track":`, `"version":`, `"album":`} {
		if bytes.Contains(readOutput(t, f.index), []byte(field)) {
			t.Fatalf("unexpected display field %s in index", field)
		}
	}

	var details []recording
	for _, part := range index.Shards {
		var page shard
		f.verifyPart(t, part.Hash, &page)
		if page.SchemaVersion != 1 || len(page.Recordings) != part.Count {
			t.Fatalf("invalid details for %+v", part)
		}
		details = append(details, page.Recordings...)
	}
	if !reflect.DeepEqual(details, full.Recordings) {
		t.Fatalf("reassembled details differ from full release: %+v", details)
	}
	var search [][]string
	f.verifyPart(t, index.SearchHash, &search)
	if len(search) != len(details) {
		t.Fatalf("wrong number of search entries: %d", len(search))
	}
	for i, r := range details {
		want := indexEntry{
			RecordingID: r.RecordingID, SongID: r.SongID, Themes: r.Themes,
			Artist: r.Artist, Year: r.Year, Genre: r.Genre, Region: r.Region,
			Popularity: r.Popularity, Tier: r.Tier,
		}
		if !reflect.DeepEqual(index.Entries[i], want) ||
			!reflect.DeepEqual(search[i], []string{r.Title, r.Album, r.Version}) {
			t.Fatalf("entry or search row %d does not match recording %+v", i, r)
		}
	}
}

func TestRepublishShards(t *testing.T) {
	f := setupShards(t)
	index := f.publish(t, 1, false)
	if _, err := os.Stat(f.index + ".gz"); !os.IsNotExist(err) {
		t.Fatal("unexpected gzip in plain mode")
	}
	if bytes.Contains(readOutput(t, f.index), []byte(`"genre"`)) {
		t.Fatal("old source should omit missing genre")
	}
	f.publish(t, 1, true)
	old := filepath.Join(f.parts, index.Shards[1].Hash+".json")
	search := filepath.Join(f.parts, index.SearchHash+".json")
	unchanged := make(map[string]os.FileInfo)
	for _, path := range []string{f.index, old, search} {
		checkGzipOutput(t, path)
		for _, suffix := range []string{"", ".gz"} {
			info, err := os.Stat(path + suffix)
			if err != nil {
				t.Fatal(err)
			}
			unchanged[path+suffix] = info
		}
	}
	f.publish(t, 1, true)
	for path, previous := range unchanged {
		info, err := os.Stat(path)
		if err != nil || !os.SameFile(previous, info) || !info.ModTime().Equal(previous.ModTime()) {
			t.Fatalf("unchanged artifact rewritten: %s (%v)", path, err)
		}
	}

	// Damaged or missing files are repaired at the same URL.
	writeInput(t, old, "bad")
	writeInput(t, search+".gz", "bad")
	if err := os.Remove(f.index + ".gz"); err != nil {
		t.Fatal(err)
	}
	f.publish(t, 1, true)
	checkGzipOutput(t, f.index)
	checkGzipOutput(t, old)
	checkGzipOutput(t, search)

	writeInput(t, f.in, header+studio+strings.Replace(live, "晴天", "晴天现场", 1))
	next := f.publish(t, 1, true)
	if index.Shards[0] != next.Shards[0] || index.Shards[1] == next.Shards[1] || index.SearchHash == next.SearchHash {
		t.Fatal("only modified content should receive a new URL")
	}
	var retained shard
	f.verifyPart(t, index.Shards[1].Hash, &retained)
	if retained.Recordings[0].Title != "晴天" {
		t.Fatal("cached index points at replaced content")
	}
	f.verifyPart(t, index.SearchHash, &[][]string{})
}

func TestShardsRejectInconsistentReleases(t *testing.T) {
	f := setupShards(t)
	f.publish(t, 1, true)
	previous := readOutput(t, f.index)
	full := readOutput(t, f.out)
	for _, test := range []struct {
		opts PublishOptions
		csv  string
		want string
	}{
		{PublishOptions{ShardSize: -1}, header + studio, "-shard-size"},
		{PublishOptions{Gzip: true}, header + studio, "-shard-size"},
		// Only the shard count changes, so the v1 gzip guard alone is insufficient.
		{PublishOptions{ShardSize: 2}, header + studio + live, "-gzip"},
		{PublishOptions{Gzip: true, ShardSize: 2}, header, "曲库不能为空"},
	} {
		writeInput(t, f.in, test.csv)
		_, err := PublishWithOptions(f.in, f.albums, f.db, f.out, test.opts)
		if err == nil || !strings.Contains(err.Error(), test.want) {
			t.Fatalf("expected rejection with %q, got %v", test.want, err)
		}
		if !bytes.Equal(previous, readOutput(t, f.index)) || !bytes.Equal(full, readOutput(t, f.out)) {
			t.Fatal("rejected release changed a published file")
		}
		checkGzipOutput(t, f.out)
		checkGzipOutput(t, f.index)
		for _, dir := range []string{f.parts, filepath.Dir(f.index)} {
			if files, err := filepath.Glob(filepath.Join(dir, ".catalog-*")); err != nil || len(files) > 0 {
				t.Fatalf("staging files leaked: %v, %v", files, err)
			}
		}
	}
}

func TestShardPathsDoNotOverwriteSources(t *testing.T) {
	f := setupShards(t)
	for _, path := range []string{f.index, f.index + ".gz", filepath.Join(f.parts, "input.csv")} {
		if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
			t.Fatal(err)
		}
		writeInput(t, path, header+studio)
		if _, err := PublishWithOptions(path, f.albums, f.db, f.out, PublishOptions{Gzip: true, ShardSize: 1}); err == nil {
			t.Fatalf("unprotected path %s", path)
		}
		if string(readOutput(t, path)) != header+studio {
			t.Fatal("source overwritten")
		}
	}
}

// Block a newly published search file, after detail files have already been
// staged. The public release must still point to the original complete set.
func TestFailedPartKeepsLastIndex(t *testing.T) {
	f := setupShards(t)
	index := f.publish(t, 1, true)
	previous := readOutput(t, f.index)
	full := readOutput(t, f.out)
	writeInput(t, f.in, header+strings.Replace(studio, "晴天", "晴天新版", 1))
	search, err := json.Marshal([][3]string{{"晴天新版", "叶惠美", "录音室版"}})
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(f.parts, fmt.Sprintf("%x.json.gz", sha256.Sum256(search)))
	if err := os.Mkdir(path, 0755); err != nil {
		t.Fatal(err)
	}
	if _, err := PublishWithOptions(f.in, f.albums, f.db, f.out, PublishOptions{Gzip: true, ShardSize: 1}); err == nil {
		t.Fatal("blocked part should abort publication")
	}
	if !bytes.Equal(previous, readOutput(t, f.index)) || !bytes.Equal(full, readOutput(t, f.out)) {
		t.Fatal("a new release was installed despite the missing part")
	}
	checkGzipOutput(t, f.index)
	checkGzipOutput(t, f.out)
	for _, info := range index.Shards {
		f.verifyPart(t, info.Hash, &shard{})
	}
	f.verifyPart(t, index.SearchHash, &[][]string{})
}
