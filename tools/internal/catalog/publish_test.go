package catalog

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

const (
	header      = "songId,recordingId,title,artist,album,year,track,version,theme\n"
	studio      = "sun,sun-studio,晴天,周杰伦,叶惠美,2003,3,录音室版,mandarin\n"
	live        = "sun,sun-live,晴天,周杰伦,2004无与伦比演唱会,2004,4,现场版,mandarin\n"
	studioAlbum = `{"albumId":"studio","title":"录音室精选","artist":"周杰伦","year":2003,"trackCount":1,"recordingIds":["sun-studio"]}`
)

func writeInput(t *testing.T, path, content string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(content), 0600); err != nil {
		t.Fatal(err)
	}
}

func readOutput(t *testing.T, file string) []byte {
	t.Helper()
	raw, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func TestPublish(t *testing.T) {
	dir := t.TempDir()
	in := filepath.Join(dir, "in.csv")
	albums := filepath.Join(dir, "albums.json")
	writeInput(t, albums, "["+studioAlbum+"]")
	db := filepath.Join(dir, "work", "catalog.db")
	out := filepath.Join(dir, "public", "catalog.json")
	extra := strings.Replace(studio, "mandarin", "asia", 1)
	writeInput(t, in, "\ufeff"+header+studio+studio+extra+
		strings.Replace(live, "晴天", "  晴天  ", 1))

	if n, err := Publish(in, albums, db, out); err != nil || n != 2 {
		t.Fatalf("published %d: %v", n, err)
	}
	raw := readOutput(t, out)
	var got catalog
	if err := json.Unmarshal(raw, &got); err != nil {
		t.Fatal(err)
	}
	if got.SchemaVersion != 1 || len(got.Recordings) != 2 {
		t.Fatalf("unexpected snapshot: %+v", got)
	}
	a, b := got.Recordings[0], got.Recordings[1]
	if a.SongID != b.SongID || a.RecordingID != "sun-studio" || b.RecordingID != "sun-live" ||
		b.Title != "晴天" || a.Album != "叶惠美" || a.Track != 3 || b.Year != 2004 ||
		!slices.Equal(a.Themes, []string{"asia", "mandarin"}) {
		t.Fatalf("incorrect recording or topic merge: %+v", got.Recordings)
	}
	if _, err := Publish(in, albums, db, out); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(raw, readOutput(t, out)) {
		t.Fatal("repeating an import changed the catalog")
	}

	writeInput(t, in, header+live)
	writeInput(t, albums, "["+strings.Replace(studioAlbum, "sun-studio", "sun-live", 1)+"]")
	if n, err := Publish(in, albums, db, out); err != nil || n != 1 || bytes.Contains(readOutput(t, out), []byte("sun-studio")) {
		t.Fatalf("removed records persisted in the next snapshot: n=%d, err=%v", n, err)
	}
}

func TestInvalidImportKeepsPreviousCatalog(t *testing.T) {
	dir := t.TempDir()
	in := filepath.Join(dir, "in.csv")
	albums := filepath.Join(dir, "albums.json")
	writeInput(t, albums, "["+studioAlbum+"]")
	db := filepath.Join(dir, "catalog.db")
	out := filepath.Join(dir, "catalog.json")
	writeInput(t, in, header+studio)
	if _, err := Publish(in, albums, db, out); err != nil {
		t.Fatal(err)
	}
	previous := readOutput(t, out)

	for name, text := range map[string]string{
		"empty":    header,
		"header":   "songId,recordingId\nx,y\n",
		"fields":   header + live + "x,y\n",
		"conflict": header + live + strings.Replace(live, "sun,", "different,", 1),
		"year":     header + strings.Replace(live, ",2004,", ",year,", 1),
		"track":    header + strings.Replace(live, ",4,", ",0,", 1),
		"blank":    header + strings.Replace(live, "周杰伦", "   ", 1),
		"theme":    header + strings.Replace(live, "mandarin", "other", 1),
		"encoding": header + strings.Replace(live, "周杰伦", "\xff", 1),
	} {
		t.Run(name, func(t *testing.T) {
			writeInput(t, in, text)
			if _, err := Publish(in, albums, db, out); err == nil {
				t.Fatal("invalid CSV was published")
			}
			if !bytes.Equal(previous, readOutput(t, out)) {
				t.Fatal("invalid import changed the published JSON")
			}
		})
	}

	conn, err := sql.Open("sqlite", db)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	var id string
	if err := conn.QueryRow("SELECT recording_id FROM recordings").Scan(&id); err != nil || id != "sun-studio" {
		t.Fatalf("expected previous recording, got %q: %v", id, err)
	}
}

func TestDistinctPaths(t *testing.T) {
	dir := t.TempDir()
	in := filepath.Join(dir, "in.csv")
	albums := filepath.Join(dir, "albums.json")
	writeInput(t, albums, "["+studioAlbum+"]")
	writeInput(t, in, header+studio)
	if _, err := Publish(in, albums, filepath.Join(dir, "data.db"), in); err == nil {
		t.Fatal("output would overwrite the source CSV")
	}
	if _, err := Publish(in, albums, filepath.Join(dir, "data.db"), albums); err == nil {
		t.Fatal("output would overwrite the album list")
	}
}

func TestPublishWhileServing(t *testing.T) {
	dir := t.TempDir()
	in := filepath.Join(dir, "in.csv")
	albums := filepath.Join(dir, "albums.json")
	writeInput(t, albums, "["+studioAlbum+"]")
	db := filepath.Join(dir, "catalog.db")
	out := filepath.Join(dir, "catalog.json")
	writeInput(t, in, header+studio)
	if _, err := Publish(in, albums, db, out); err != nil {
		t.Fatal(err)
	}

	// Simulate a server reading the current file. An unchanged snapshot
	// should be published successfully without replacing the file.
	reader, err := os.Open(out)
	if err != nil {
		t.Fatal(err)
	}
	defer reader.Close()
	before, err := reader.Stat()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Publish(in, albums, db, out); err != nil {
		t.Fatal(err)
	}
	after, err := os.Stat(out)
	if err != nil || !os.SameFile(before, after) || before.ModTime() != after.ModTime() {
		t.Fatalf("unchanged file was replaced or rewritten: %v", err)
	}

	// Windows can deny the rename until the reader releases its handle.
	writeInput(t, in, header+studio+live)
	release := time.AfterFunc(80*time.Millisecond, func() { reader.Close() })
	defer release.Stop()
	n, err := Publish(in, albums, db, out)
	if err != nil || n != 2 || !bytes.Contains(readOutput(t, out), []byte("sun-live")) {
		t.Fatalf("replacement after temporary lock: n=%d, err=%v", n, err)
	}
}
