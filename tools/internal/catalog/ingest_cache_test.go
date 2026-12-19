package catalog

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

var onlineAlbumPlan = strings.Replace(albumPlan, `,"source":"studio.json"`, "", 1)

// A cache or offline test must never reach the real network.
func batchClient(t *testing.T, opts IngestOptions, body string) *lookupClient {
	t.Helper()
	called := false
	return &lookupClient{opts: opts, http: &http.Client{Transport: lookupTransport(func(req *http.Request) (*http.Response, error) {
		if body == "" || called || req.URL.Query().Get("country") != "us" || req.URL.Query().Get("id") != "321" {
			t.Fatalf("意外请求 %s", req.URL)
		}
		called = true
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body))}, nil
	})}}
}

func TestIngestCacheResumesAfterLateFailure(t *testing.T) {
	bad := strings.Replace(livePlan, "sun", "missing", 1)
	plan, input, albums, out := ingestFixture(t, onlineAlbumPlan, bad)
	opts := IngestOptions{CacheDir: t.TempDir()}
	client := batchClient(t, opts, albumData)
	if _, err := client.ingest(plan, input, albums, out); err == nil || !strings.Contains(err.Error(), "missing") {
		t.Fatalf("应在第二张发行版失败 %v", err)
	}
	if _, err := os.Stat(out); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("提前创建了候选目录")
	}
	cached := filepath.Join(opts.CacheDir, "lookup-us-321.json")
	if string(readOutput(t, cached)) != albumData {
		t.Fatal("未保存第一张发行版有效的原始响应")
	}

	// The corrected batch can now run fully offline. Explicit sources bypass
	// even a corrupt cache entry for the same release.
	writeInput(t, filepath.Join(opts.CacheDir, "lookup-cn-765.json"), "invalid")
	writeInput(t, plan, `{"releases":[`+onlineAlbumPlan+","+livePlan+`]}`)
	opts.Offline = true
	stats, err := batchClient(t, opts, "").ingest(plan, input, albums, out)
	if err != nil || stats.CacheHits != 1 || stats.Fetched != 0 || stats.NewRecordings != 3 {
		t.Fatalf("离线恢复失败 %+v，%v", stats, err)
	}
	for _, name := range []string{"recordings.csv", "SOURCES.md", "albums.json", "review.json"} {
		if strings.Contains(string(readOutput(t, filepath.Join(out, name))), "invalid.example") {
			t.Fatalf("原始资源地址出现在 %s", name)
		}
	}
}

func TestIngestRefreshValidatesBeforeReplacing(t *testing.T) {
	plan, input, albums, out := ingestFixture(t, onlineAlbumPlan, onlineAlbumPlan)
	opts := IngestOptions{CacheDir: t.TempDir(), Refresh: true}
	path := filepath.Join(opts.CacheDir, "lookup-us-321.json")
	old := strings.Replace(albumData, "新专辑", "旧标题", 1)
	writeInput(t, path, old)
	for _, bad := range []string{
		"not JSON",
		strings.ReplaceAll(albumData, "321", "999"),
		strings.Replace(albumData, `"trackCount":2`, `"trackCount":3`, 1),
		strings.Replace(albumData, `"trackId":323`, `"trackId":1000000000000000000`, 1),
	} {
		if _, err := batchClient(t, opts, bad).ingest(plan, input, albums, out); err == nil ||
			string(readOutput(t, path)) != old {
			t.Fatalf("错误响应应保留原缓存，错误 %v", err)
		}
	}
	stats, err := batchClient(t, opts, albumData).ingest(plan, input, albums, out)
	if err != nil || stats.Fetched != 1 || stats.CacheHits != 1 || stats.Reused != 2 ||
		string(readOutput(t, path)) != albumData {
		t.Fatalf("同一发行版的刷新或复用失败 %+v，%v", stats, err)
	}
	opts.Refresh = false
	stats, err = batchClient(t, opts, "").ingest(plan, input, albums, out)
	if err != nil || stats.Fetched != 0 || stats.CacheHits != 2 {
		t.Fatalf("复跑候选不应触发请求 %+v，%v", stats, err)
	}
	writeInput(t, path, strings.ReplaceAll(albumData, "321", "999"))
	if _, err := batchClient(t, opts, "").ingest(plan, input, albums, out); err == nil || !strings.Contains(err.Error(), "-refresh") {
		t.Fatalf("损坏的缓存未提示刷新 %v", err)
	}
}

func TestIngestCacheIsolation(t *testing.T) {
	plan, input, albums, out := ingestFixture(t, onlineAlbumPlan)
	dir := t.TempDir()
	writeInput(t, filepath.Join(dir, "lookup-cn-321.json"), albumData)
	for _, test := range []struct {
		opts IngestOptions
		want string
	}{
		{IngestOptions{Offline: true, CacheDir: dir}, "离线"},
		{IngestOptions{Offline: true}, "离线"},
		{IngestOptions{Refresh: true}, "-cache"},
		{IngestOptions{Refresh: true, CacheDir: dir, Offline: true}, "-offline"},
		{IngestOptions{CacheDir: out}, "候选目录"},
		{IngestOptions{CacheDir: filepath.Join(out, "nested")}, "候选目录"},
	} {
		if _, err := batchClient(t, test.opts, "").ingest(plan, input, albums, out); err == nil || !strings.Contains(err.Error(), test.want) {
			t.Fatalf("%+v 期待 %q，实际 %v", test.opts, test.want, err)
		}
	}
	mixed := strings.Replace(albumPlan, "studio.json", "lookup-us-321.json", 1)
	writeInput(t, plan, `{"releases":[`+onlineAlbumPlan+","+mixed+`]}`)
	opts := IngestOptions{Refresh: true, CacheDir: filepath.Dir(plan)}
	if _, err := batchClient(t, opts, "").ingest(plan, input, albums, out); err == nil || !strings.Contains(err.Error(), "冲突") {
		t.Fatalf("未拒绝 source 与缓存同名 %v", err)
	}
}

func TestIngestReviewCountsDistinctSongs(t *testing.T) {
	another := strings.Replace(albumPlan, "asia", "global", 1)
	plan, input, albums, out := ingestFixture(t, albumPlan, another, livePlan)
	if _, err := IngestWithOptions(plan, input, albums, out, IngestOptions{Offline: true}); err != nil {
		t.Fatal(err)
	}
	var v candidateReview
	if err := json.Unmarshal(readOutput(t, filepath.Join(out, "review.json")), &v); err != nil {
		t.Fatal(err)
	}
	if v.Songs != 3 || v.Recordings != 4 || v.Albums != 2 || v.AlbumSongs != 3 || v.SingleSongs != 0 ||
		v.ThemeSongs["asia"] != 2 || v.ThemeSongs["global"] != 2 || v.ThemeSongs["mandarin"] != 1 ||
		len(v.Versions) != 1 || !slices.Equal(v.Versions["sun"], []string{"sun-studio", "sun-live-2004"}) {
		t.Fatalf("按独立歌曲统计失败 %+v", v)
	}
}

func TestIngestNameCollisionListsEveryCandidate(t *testing.T) {
	ambiguous := strings.Replace(livePlan, `,"songIds":{"2":"sun"}`, "", 1)
	plan, input, albums, out := ingestFixture(t, ambiguous)
	writeInput(t, input, string(readOutput(t, input))+"sun2,other,晴天,周杰伦,别的专辑,2003,1,录音室版,mandarin,cn/111,流行,华语\n")
	if _, err := Ingest(plan, input, albums, out); err == nil || !strings.Contains(err.Error(), `"sun" "sun2"`) {
		t.Fatalf("不能把最后一次出现的同名歌曲当成唯一候选 %v", err)
	}
	writeInput(t, plan, `{"releases":[`+livePlan+`]}`)
	if stats, err := Ingest(plan, input, albums, out); err != nil || stats.NewSongs != 0 || stats.NewRecordings != 1 {
		t.Fatalf("显式关联失败 %+v，%v", stats, err)
	}
}

func TestIngestDetectsNormalizedDuplicateTitles(t *testing.T) {
	plan, input, albums, out := ingestFixture(t, albumPlan)
	data := strings.NewReplacer("第一首, 序曲", "Good  Day", "第二首", "good day").Replace(albumData)
	writeInput(t, filepath.Join(filepath.Dir(plan), "studio.json"), data)
	if _, err := Ingest(plan, input, albums, out); err == nil || !strings.Contains(err.Error(), "songIds") {
		t.Fatalf("同名异写没有要求核对 %v", err)
	}
}

func TestIngestLatestContainsOnlyNewRecordingsInOrder(t *testing.T) {
	another := strings.Replace(albumPlan, "asia", "global", 1)
	plan, input, albums, out := ingestFixture(t, albumPlan, another, livePlan, albumPlan)
	if _, err := Ingest(plan, input, albums, out); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(out, "latest.json")
	data := readOutput(t, path)
	var ids []string
	if err := json.Unmarshal(data, &ids); err != nil || !slices.Equal(ids, []string{
		"new-lp-01-studio", "new-lp-02-studio", "sun-live-2004",
	}) {
		t.Fatalf("新增录音应按批次和曲序列出，每个 ID 仅一次 %q，%v", data, err)
	}
	csv, targets := filepath.Join(out, "recordings.csv"), filepath.Join(out, "albums.json")
	if _, err := Ingest(plan, csv, targets, out); err != nil || string(readOutput(t, path)) != string(data) {
		t.Fatalf("原地复核改变了上新清单 %v", err)
	}
	next := filepath.Join(filepath.Dir(out), "next")
	writeInput(t, plan, `{"releases":[`+strings.Replace(another, "global", "scores", 1)+`]}`)
	stats, err := Ingest(plan, csv, targets, next)
	if err != nil || stats.NewThemes != 2 || stats.NewRecordings != 0 ||
		strings.TrimSpace(string(readOutput(t, filepath.Join(next, "latest.json")))) != "[]" {
		t.Fatalf("仅增加专题关联时应输出空数组 %+v，%v", stats, err)
	}
}
