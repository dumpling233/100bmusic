package catalog

import (
	"bytes"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

func TestPublishRecordingTopics(t *testing.T) {
	dir := t.TempDir()
	input, albums := filepath.Join(dir, "songs.csv"), filepath.Join(dir, "albums.json")
	db, output := filepath.Join(dir, "db.sqlite"), filepath.Join(dir, "catalog.json")
	writeInput(t, albums, "["+studioAlbum+"]")
	publish := func(csv string) error {
		writeInput(t, input, csv)
		_, err := Publish(input, albums, db, output)
		return err
	}
	names := strings.TrimSpace(header) + ",appleMusic,genre,region\n"
	row := strings.TrimSpace(studio) + ",cn/535824738, 流行 ,华语\n"
	if err := publish(names + row + strings.Replace(row, "mandarin", "asia", 1)); err != nil {
		t.Fatal(err)
	}
	previous := readOutput(t, output)
	var data catalog
	if err := json.Unmarshal(previous, &data); err != nil {
		t.Fatal(err)
	}
	if len(data.Recordings) != 1 || data.Recordings[0].Genre != "流行" || data.Recordings[0].Region != "华语" ||
		len(data.Recordings[0].Themes) != 2 {
		t.Fatalf("分类未正确发布: %+v", data.Recordings)
	}
	for _, invalid := range []string{
		names + strings.Replace(row, "流行", "", 1),
		names + strings.Replace(row, "华语", "", 1),
		names + row + strings.Replace(row, "华语", "日本", 1),
		names + row + strings.Replace(row, "流行", "摇滚", 1),
		strings.Replace(names, ",region", "", 1) + row,
	} {
		if err := publish(invalid); err == nil || !bytes.Equal(previous, readOutput(t, output)) {
			t.Fatal("无效分类应被拒绝并保留原曲库")
		}
	}
	if err := publish(header + studio); err != nil {
		t.Fatal(err)
	}
	if raw := readOutput(t, output); bytes.Contains(raw, []byte("genre")) || bytes.Contains(raw, []byte("region")) {
		t.Fatal("旧格式重建后不应遗留原分类")
	}
}
