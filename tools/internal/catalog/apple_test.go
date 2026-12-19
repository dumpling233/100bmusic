package catalog

import (
	"bytes"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

func TestAppleSongLinks(t *testing.T) {
	dir := t.TempDir()
	input := filepath.Join(dir, "songs.csv")
	albums := filepath.Join(dir, "albums.json")
	db := filepath.Join(dir, "db.sqlite")
	output := filepath.Join(dir, "catalog.json")
	writeInput(t, albums, "["+studioAlbum+"]")
	withRef := func(row, ref string) string {
		return strings.TrimSuffix(row, "\n") + "," + ref + "\n"
	}
	extended := withRef(header, "appleMusic")
	row := withRef(studio, "tw/535824738")
	publish := func(csv string) error {
		writeInput(t, input, csv)
		_, err := Publish(input, albums, db, output)
		return err
	}
	if err := publish(extended + row + strings.Replace(row, "mandarin", "asia", 1) + withRef(live, "")); err != nil {
		t.Fatal(err)
	}
	raw := readOutput(t, output)
	var data catalog
	if err := json.Unmarshal(raw, &data); err != nil {
		t.Fatal(err)
	}
	if len(data.Recordings) != 2 || data.Recordings[0].AppleMusic != "tw/535824738" ||
		len(data.Recordings[0].Themes) != 2 || bytes.Count(raw, []byte("appleMusic")) != 1 {
		t.Fatalf("incorrect links: %+v", data.Recordings)
	}
	for _, extra := range []string{
		withRef(live, "https://invalid.example/35"), withRef(live, "tw/0"), withRef(live, "tw/1?x"),
		withRef(live, "tw/535824738"), withRef(studio, ""), withRef(studio, "tw/2"),
	} {
		if err := publish(extended + row + extra); err == nil || !bytes.Equal(readOutput(t, output), raw) {
			t.Fatalf("accepted invalid link or replaced snapshot: %q", extra)
		}
	}
	if err := publish(header + studio); err != nil || bytes.Contains(readOutput(t, output), []byte("appleMusic")) {
		t.Fatalf("legacy input must not retain previous links: %v", err)
	}
}
