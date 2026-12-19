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
	"time"
)

const (
	albumPlan = `{"country":"us","collectionId":321,"theme":"asia","genre":"流行","region":"华语","mode":"album","version":"录音室版","source":"studio.json","slug":"new-lp"}`
	livePlan  = `{"country":"cn","collectionId":765,"theme":"mandarin","genre":"流行","region":"华语","mode":"singles","tracks":[2],"source":"live.json","version":"现场版","titles":{"2":"晴天"},"year":2004,"songIds":{"2":"sun"}}`
	albumData = `{"resultCount":3,"results":[
		{"wrapperType":"collection","collectionType":"Album","collectionId":321,"collectionName":"新专辑","artistName":"甲","releaseDate":"2020-01-01T00:00:00Z","trackCount":2,"artworkUrl100":"https://invalid.example/cover"},
		{"wrapperType":"track","kind":"song","collectionId":321,"trackNumber":2,"trackName":"第二首","trackId":323,"discNumber":1,"discCount":1,"previewUrl":"https://invalid.example/song"},
		{"wrapperType":"track","kind":"song","collectionId":321,"trackNumber":1,"trackName":"第一首, 序曲","trackId":322}]}`
	liveData = `{"resultCount":2,"results":[
		{"wrapperType":"collection","collectionType":"Album","collectionId":765,"collectionName":"演唱会","artistName":"周杰伦","trackCount":15},
		{"wrapperType":"track","kind":"song","collectionId":765,"trackNumber":2,"trackName":"晴天 (Live)","trackId":766}]}`
)

func ingestFixture(t *testing.T, plans ...string) (plan, input, albums, out string) {
	t.Helper()
	dir := t.TempDir()
	input, albums = filepath.Join(dir, "recordings.csv"), filepath.Join(dir, "albums.json")
	plan, out = filepath.Join(dir, "plan.json"), filepath.Join(dir, "out")
	writeInput(t, input, strings.Join(withTopics, ",")+"\n"+strings.TrimSpace(studio)+",cn/535824738,流行,华语\n")
	writeInput(t, albums, "["+studioAlbum+"]")
	writeInput(t, plan, `{"releases":[`+strings.Join(plans, ",")+`]}`)
	writeInput(t, filepath.Join(dir, "studio.json"), albumData)
	writeInput(t, filepath.Join(dir, "live.json"), liveData)
	return
}

func TestIngestOfflineAlbumAndVersion(t *testing.T) {
	// Same Apple ID in another country must keep the original links and IDs.
	other := strings.ReplaceAll(strings.ReplaceAll(albumPlan, "us", "cn"), "asia", "global")
	plan, input, albums, out := ingestFixture(t, albumPlan, other, livePlan)
	original := string(readOutput(t, input))
	want := IngestStats{NewSongs: 2, NewRecordings: 3, NewAlbums: 1, Reused: 2, NewThemes: 2}
	for range 2 {
		stats, err := Ingest(plan, input, albums, out)
		if err != nil || stats != want {
			t.Fatalf("候选统计 %+v，错误 %v", stats, err)
		}
	}

	csv, targets := filepath.Join(out, "recordings.csv"), filepath.Join(out, "albums.json")
	sources := string(readOutput(t, filepath.Join(out, "SOURCES.md")))
	if !strings.Contains(sources, "new-lp-2020 · [us/321]") || !strings.Contains(sources, "sun-live-2004") ||
		strings.Contains(sources+string(readOutput(t, csv))+string(readOutput(t, targets)), "invalid.example") {
		t.Fatalf("来源或资源过滤错误 %q", sources)
	}
	if original != string(readOutput(t, input)) || string(readOutput(t, albums)) != "["+studioAlbum+"]" {
		t.Fatal("改写了原始文件")
	}
	dir := t.TempDir()
	published := filepath.Join(dir, "catalog.json")
	if n, err := PublishWithGzip(csv, targets, filepath.Join(dir, "test.db"), published); err != nil || n != 4 {
		t.Fatalf("发布 %d 条，错误 %v", n, err)
	}
	var data catalog
	if err := json.Unmarshal(readOutput(t, published), &data); err != nil {
		t.Fatal(err)
	}
	if len(data.Albums) != 2 || !slices.Equal(data.Albums[1].RecordingIDs, []string{"new-lp-01-studio", "new-lp-02-studio"}) {
		t.Fatalf("专辑顺序错误 %+v", data.Albums)
	}
	r := data.Recordings[1]
	if r.Title != "第一首, 序曲" || r.AppleMusic != "us/322" || !slices.Equal(r.Themes, []string{"asia", "global"}) {
		t.Fatalf("多主题重复录音错误 %+v", r)
	}
	live := data.Recordings[3]
	if live.RecordingID != "sun-live-2004" || live.SongID != "sun" || live.Title != "晴天" || live.Track != 2 {
		t.Fatalf("版本关联错误 %+v", live)
	}
	// Feeding the candidate back into the tool also leaves the files unchanged.
	stats, err := Ingest(plan, csv, targets, out)
	if err != nil || stats != (IngestStats{Reused: 5}) {
		t.Fatalf("复跑结果 %+v，错误 %v", stats, err)
	}
}

func TestIngestRejectsIncompleteOrAmbiguousRelease(t *testing.T) {
	for _, test := range []struct{ name, plan, data, want string }{
		{"同名未绑定", strings.Replace(livePlan, `,"songIds":{"2":"sun"}`, "", 1), albumData, "songIds"},
		{"错误歌曲", strings.Replace(livePlan, "sun", "typo", 1), albumData, "不存在"},
		{"同版本", strings.Replace(livePlan, "现场版", "录音室版", 1), albumData, "相同版本"},
		{"平台编号冲突", albumPlan, strings.Replace(albumData, "323", "535824738", 1), "元数据冲突"},
		{"错误发行版", albumPlan, strings.Replace(albumData, "321", "999", 1), "发行版编号"},
		{"专辑缺曲", albumPlan, strings.Replace(albumData, `"trackCount":2`, `"trackCount":3`, 1), "应有 3 首"},
		{"重复曲序", albumPlan, strings.Replace(albumData, `"trackNumber":2`, `"trackNumber":1`, 1), "重复"},
		{"重复平台编号", albumPlan, strings.Replace(albumData, "323", "322", 1), "重复"},
		{"多碟", albumPlan, strings.Replace(albumData, `"discCount":1`, `"discCount":2`, 1), "单碟"},
		{"非歌曲", albumPlan, strings.Replace(albumData, "song", "video", 1), "不是专辑或歌曲"},
		{"越界", strings.Replace(livePlan, "[2]", "[4]", 1), albumData, "曲序"},
		{"未选中", strings.Replace(livePlan, `"2":"sun"`, `"1":"sun"`, 1), albumData, "未选中"},
		{"错误地区", strings.Replace(albumPlan, "us", "us&x=y", 1), albumData, "country"},
		{"未知字段", strings.Replace(albumPlan, "source", "sorce", 1), albumData, "sorce"},
		{"计划键重复", strings.Replace(albumPlan, `"us"`, `"us","country":"cn"`, 1), albumData, "重复"},
		{"来源不可为空", strings.Replace(albumPlan, `"studio.json"`, "null", 1), albumData, "null"},
		{"曲序别名", strings.Replace(livePlan, `"2":"sun"`, `"02":"sun"`, 1), albumData, "曲序"},
		{"曲目总数矛盾", albumPlan, strings.Replace(albumData, `"trackId":322`, `"trackId":322,"trackCount":3`, 1), "曲目总数"},
		{"外部路径", strings.Replace(albumPlan, "studio.json", "../a.json", 1), albumData, "source"},
		{"完整专辑子集", strings.Replace(albumPlan, `"album"`, `"album","tracks":[1]`, 1), albumData, "tracks"},
		{"结果缺失", albumPlan, `{"resultCount":0,"results":[]}`, "无结果"},
	} {
		t.Run(test.name, func(t *testing.T) {
			plan, input, albums, out := ingestFixture(t, test.plan)
			writeInput(t, filepath.Join(filepath.Dir(plan), "studio.json"), test.data)
			_, err := Ingest(plan, input, albums, out)
			if err == nil || !strings.Contains(err.Error(), test.want) {
				t.Fatalf("预期 %q，实际 %v", test.want, err)
			}
			if _, err := os.Stat(out); !errors.Is(err, os.ErrNotExist) {
				t.Fatal("失败后留下了不完整的候选")
			}
		})
	}
}

func TestIngestRepeatedReleaseAndLateFailure(t *testing.T) {
	plan, input, albums, out := ingestFixture(t, albumPlan, albumPlan)
	if stats, err := Ingest(plan, input, albums, out); err != nil ||
		stats != (IngestStats{NewSongs: 2, NewRecordings: 2, NewAlbums: 1, Reused: 2}) {
		t.Fatalf("重复发行版应复用曲目与专辑，实际 %+v，错误 %v", stats, err)
	}
	before := string(readOutput(t, filepath.Join(out, "recordings.csv")))
	bad := strings.Replace(livePlan, "sun", "missing", 1)
	writeInput(t, plan, `{"releases":[`+albumPlan+","+bad+`]}`)
	if _, err := Ingest(plan, input, albums, out); err == nil || !strings.Contains(err.Error(), "missing") {
		t.Fatalf("未拒绝后续错误版本 %v", err)
	}
	if string(readOutput(t, filepath.Join(out, "recordings.csv"))) != before {
		t.Fatal("后续失败改写了已有候选")
	}
}

func TestIngestDoesNotOverwrite(t *testing.T) {
	plan, input, albums, out := ingestFixture(t, albumPlan)
	if _, err := Ingest(plan, input, albums, out); err != nil {
		t.Fatal(err)
	}
	writeInput(t, plan, `{"releases":[`+livePlan+`]}`)
	for _, target := range []string{out, filepath.Dir(input)} {
		csv := filepath.Join(target, "recordings.csv")
		before := string(readOutput(t, csv))
		if _, err := Ingest(plan, input, albums, target); err == nil || !strings.Contains(err.Error(), "已存在") {
			t.Fatalf("允许覆盖 %s，错误 %v", target, err)
		}
		if string(readOutput(t, csv)) != before {
			t.Fatal("改写了已有文件")
		}
	}
}

type lookupTransport func(*http.Request) (*http.Response, error)

func (rt lookupTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	return rt(req)
}

func TestLookupOnlineUsesFixedEndpoint(t *testing.T) {
	transport := lookupTransport(func(req *http.Request) (*http.Response, error) {
		if req.URL.String() != "https://itunes.apple.com/lookup?id=321&country=us&entity=song&limit=200" {
			t.Fatalf("请求地址错误 %s", req.URL)
		}
		return &http.Response{StatusCode: 429, Body: io.NopCloser(strings.NewReader(""))}, nil
	})
	client := lookupClient{http: &http.Client{Transport: transport}}
	start := time.Now()
	_, err := client.load("", &releasePlan{Country: "us", CollectionID: 321})
	if err == nil || !strings.Contains(err.Error(), "429") || client.next.Sub(start) < 3*time.Second {
		t.Fatalf("未正确处理 HTTP 错误或节流 %v", err)
	}
}
