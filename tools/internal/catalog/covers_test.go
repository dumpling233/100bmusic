package catalog

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

const (
	studioArt = "release/cf47a932-44d9-47cf-85ce-432118eda790"
	targetArt = "release-group/fcf035ae-ab1e-40d8-be96-1edd446ab46e"
	appleArt  = "apple/Music125/v4/10/ba/77/10ba77f4-47ae-8cb6-2913-cf49b78452b5/1..jpg"
	coverRow  = `{"artist":"周杰伦","album":"叶惠美","year":2003,"coverArt":"` + studioArt + `"}`
)

func TestPublishCoversByExactRelease(t *testing.T) {
	f := setupShards(t)
	dir := filepath.Dir(f.in)
	matching := strings.NewReplacer("录音室精选", "叶惠美", `"studio"`, `"also"`).Replace(studioAlbum)
	writeInput(t, f.albums, "["+studioAlbum+","+matching+"]")
	writeInput(t, f.in, header+studio+live+
		"song,other-track,另一首,周杰伦,叶惠美,2003,5,录音室版,mandarin\n"+
		"song,remaster,另一首,周杰伦,叶惠美,2021,5,重制版,mandarin\n"+
		"third,third-track,同名专辑,另一位,叶惠美,2003,1,录音室版,mandarin\n")
	before := f.publish(t, 1, true)
	original := readOutput(t, f.out)

	opts := PublishOptions{Covers: filepath.Join(dir, "covers.json"), ShardSize: 1, Gzip: true}
	publish := func() {
		t.Helper()
		if n, err := PublishWithOptions(f.in, f.albums, f.db, f.out, opts); err != nil || n != 5 {
			t.Fatalf("发布 %d 条，错误 %v", n, err)
		}
	}
	writeInput(t, opts.Covers, "[]")
	publish()
	if !bytes.Equal(original, readOutput(t, f.out)) {
		t.Fatal("空封面清单改变了旧版曲库")
	}

	// A target album may reference a track whose original release differs.
	target := strings.NewReplacer("叶惠美", "录音室精选", studioArt, targetArt).Replace(coverRow)
	writeInput(t, opts.Covers, "\ufeff["+coverRow+","+target+"]")
	opts.Latest = filepath.Join(dir, "latest.json")
	writeInput(t, opts.Latest, `["sun-live"]`)
	publish()
	publish()
	var index shardIndex
	var full catalog
	indexJSON := readOutput(t, f.index)
	if err := json.Unmarshal(indexJSON, &index); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(readOutput(t, f.out), &full); err != nil {
		t.Fatal(err)
	}
	if full.Albums[0].CoverArt != targetArt || full.Albums[1].CoverArt != studioArt ||
		!reflect.DeepEqual(index.Albums, full.Albums) || !reflect.DeepEqual(full.Latest, []string{"sun-live"}) ||
		!reflect.DeepEqual(index.Latest, full.Latest) {
		t.Fatalf("专辑封面或上新列表不一致 %+v", index)
	}
	if !reflect.DeepEqual(before.Entries, index.Entries) || index.SearchHash != before.SearchHash ||
		bytes.Count(indexJSON, []byte(`"coverArt"`)) != 2 {
		t.Fatal("封面不应写入轻量录音条目或搜索文件")
	}
	for i, want := range []string{studioArt, "", studioArt, "", ""} {
		var part shard
		f.verifyPart(t, index.Shards[i].Hash, &part)
		if full.Recordings[i].CoverArt != want || !reflect.DeepEqual(part.Recordings[0], full.Recordings[i]) {
			t.Fatalf("第 %d 条录音封面应为 %q，实际 %+v", i+1, want, part)
		}
		if (before.Shards[i] == index.Shards[i]) != (want == "") {
			t.Fatalf("第 %d 个分片的摘要未按封面变化", i+1)
		}
	}
	checkGzipOutput(t, f.index)
	checkGzipOutput(t, f.out)

	writeInput(t, opts.Covers, "["+strings.Replace(coverRow, studioArt, appleArt, 1)+"]")
	publish()
	if err := json.Unmarshal(readOutput(t, f.out), &full); err != nil {
		t.Fatal(err)
	}
	if full.Recordings[0].CoverArt != appleArt || full.Albums[1].CoverArt != appleArt {
		t.Fatalf("Apple 封面未正确写入 %+v", full.Recordings[0])
	}
}

func TestInvalidCoversRollBackWithoutPublishing(t *testing.T) {
	f := setupShards(t)
	f.publish(t, 1, true)
	previous, manifest := readOutput(t, f.out), readOutput(t, f.index)
	opts := PublishOptions{Covers: filepath.Join(filepath.Dir(f.in), "covers.json"), ShardSize: 1, Gzip: true}
	writeInput(t, f.in, header+studio)
	rows := "[" + coverRow + "]"
	for _, bad := range []string{
		"null", `{}`, `[null]`, rows + "[]", strings.Replace(rows, "2003", `"2003"`, 1),
		strings.Replace(rows, "2003", "2004", 1), strings.Replace(rows, "周杰伦", " 周杰伦", 1),
		strings.Replace(rows, "叶惠美", "未知专辑", 1),
		strings.Replace(rows, "2003", `2003,"year":2003`, 1),
		strings.Replace(rows, "2003", `2003,"url":"extra"`, 1),
		"[" + coverRow + "," + coverRow + "]",
		"[" + coverRow + "," + strings.Replace(coverRow, studioArt, targetArt, 1) + "]",
		strings.Replace(rows, studioArt, "https://example.org/"+studioArt, 1),
		strings.Replace(rows, studioArt, studioArt+"?x", 1),
		strings.Replace(rows, studioArt, studioArt+"/front-250", 1),
		strings.Replace(rows, studioArt, "release/123", 1),
		strings.Replace(rows, studioArt, strings.ToUpper(studioArt), 1),
		strings.Replace(rows, studioArt, strings.Replace(studioArt, "cf47", "CF47", 1), 1),
		strings.Replace(rows, studioArt, "apple/Music125/../a.jpg", 1),
		strings.Replace(rows, studioArt, "apple/Music125/./a.jpg", 1),
		strings.Replace(rows, studioArt, "apple/Music125/a.gif", 1),
		strings.Replace(rows, studioArt, "apple/Music125//a.jpg", 1),
		strings.Replace(rows, studioArt, "APPLE/Music125/v4/a.jpg", 1),
		strings.Replace(rows, studioArt, appleArt+"?x", 1),
	} {
		writeInput(t, opts.Covers, bad)
		if _, err := PublishWithOptions(f.in, f.albums, f.db, f.out, opts); err == nil ||
			!strings.Contains(err.Error(), "封面清单") {
			t.Fatalf("未拒绝无效封面清单 %s，错误 %v", bad, err)
		}
	}
	writeInput(t, f.albums, "["+strings.Replace(studioAlbum, "}", `,"coverArt":"https://example.org"}`, 1)+"]")
	if _, err := PublishWithOptions(f.in, f.albums, f.db, f.out, PublishOptions{ShardSize: 1, Gzip: true}); err == nil ||
		!strings.Contains(err.Error(), "-covers") {
		t.Fatalf("专辑清单中的外部地址绕过了校验 %v", err)
	}
	if !bytes.Equal(previous, readOutput(t, f.out)) || !bytes.Equal(manifest, readOutput(t, f.index)) {
		t.Fatal("无效封面清单改变了已发布曲库")
	}
	db, err := sql.Open("sqlite", f.db)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var n int
	if err := db.QueryRow("SELECT COUNT(*) FROM recordings").Scan(&n); err != nil || n != 2 {
		t.Fatalf("错误输入未回滚 SQLite 录音，共 %d 条，错误 %v", n, err)
	}
}

func TestCoverInputCannotUseReservedPaths(t *testing.T) {
	f := setupShards(t)
	f.publish(t, 1, true)
	latest := filepath.Join(filepath.Dir(f.in), "latest.json")
	writeInput(t, latest, "[]")
	for _, path := range []string{
		f.in, f.albums, latest, f.db, f.out, f.out + ".gz", f.index, f.index + ".gz",
		filepath.Join(f.parts, "covers.json"),
	} {
		opts := PublishOptions{Covers: path, Latest: latest, ShardSize: 1, Gzip: true}
		_, err := PublishWithOptions(f.in, f.albums, f.db, f.out, opts)
		if err == nil || !(strings.Contains(err.Error(), "不同文件") || strings.Contains(err.Error(), "分片目录")) {
			t.Fatalf("未提前拒绝冲突路径 %s，错误 %v", path, err)
		}
	}
	alias := filepath.Join(filepath.Dir(f.in), "alias.json")
	if err := os.Link(f.out, alias); err == nil {
		if err := validatePaths(alias, f.out); err == nil {
			t.Fatal("允许不同路径指向同一文件")
		}
	}
}
