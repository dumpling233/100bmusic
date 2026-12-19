package catalog

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestPublishAlbumTargets(t *testing.T) {
	dir := t.TempDir()
	in := filepath.Join(dir, "in.csv")
	albums := filepath.Join(dir, "albums.json")
	db := filepath.Join(dir, "catalog.db")
	out := filepath.Join(dir, "catalog.json")
	writeInput(t, in, header+studio+live+strings.Replace(studio, "mandarin", "asia", 1))
	const compilation = `{"albumId":"mix","title":"双版本精选","artist":"周杰伦","year":2010,"trackCount":2,"recordingIds":["sun-live","sun-studio"]}`
	writeInput(t, albums, "\ufeff["+studioAlbum+","+compilation+"]")
	if n, err := Publish(in, albums, db, out); err != nil || n != 2 {
		t.Fatalf("published %d: %v", n, err)
	}
	var got catalog
	if err := json.Unmarshal(readOutput(t, out), &got); err != nil {
		t.Fatal(err)
	}
	if got.SchemaVersion != 1 || len(got.Recordings) != 2 || len(got.Albums) != 2 ||
		!slices.Equal(got.Recordings[0].Themes, []string{"asia", "mandarin"}) {
		t.Fatalf("unexpected snapshot: %+v", got)
	}
	a, b := got.Albums[0], got.Albums[1]
	if a.AlbumID != "studio" || !slices.Equal(a.RecordingIDs, []string{"sun-studio"}) ||
		b.AlbumID != "mix" || b.Title != "双版本精选" || b.Artist != "周杰伦" || b.Year != 2010 ||
		b.TrackCount != 2 || !slices.Equal(b.RecordingIDs, []string{"sun-live", "sun-studio"}) {
		t.Fatalf("incorrect targets or order: %+v", got.Albums)
	}

	// An albums-only edit must not be skipped by the unchanged-file check.
	writeInput(t, albums, "["+studioAlbum+"]")
	if _, err := Publish(in, albums, db, out); err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(readOutput(t, out), []byte("双版本精选")) {
		t.Fatal("removed album still published")
	}
}

func TestInvalidAlbumListRollsBack(t *testing.T) {
	dir := t.TempDir()
	in := filepath.Join(dir, "in.csv")
	albums := filepath.Join(dir, "albums.json")
	db := filepath.Join(dir, "catalog.db")
	out := filepath.Join(dir, "catalog.json")
	writeInput(t, in, header+studio)
	writeInput(t, albums, "["+studioAlbum+"]")
	if _, err := Publish(in, albums, db, out); err != nil {
		t.Fatal(err)
	}
	previous := readOutput(t, out)

	// Only the live version exists in the incoming CSV. The previous database
	// still contains the studio version and must not satisfy the new targets.
	writeInput(t, in, header+live)
	valid := strings.Replace(studioAlbum, "sun-studio", "sun-live", 1)
	change := func(old, next string) string {
		return "[" + strings.Replace(valid, old, next, 1) + "]"
	}
	for name, input := range map[string]string{
		"malformed":        "[",
		"trailing":         "[" + valid + "][]",
		"empty":            "[]",
		"null":             "null",
		"encoding":         change("周杰伦", "\xff"),
		"blankID":          change("studio", " "),
		"spaceID":          change("studio", "studio "),
		"duplicateAlbum":   "[" + valid + "," + valid + "]",
		"title":            change("录音室精选", ""),
		"artist":           change("周杰伦", " "),
		"year":             change("2003", "999"),
		"trackCount":       change(`"trackCount":1`, `"trackCount":2`),
		"noTracks":         change(`1,"recordingIds":["sun-live"]`, `0,"recordingIds":[]`),
		"duplicateTrack":   change(`1,"recordingIds":["sun-live"]`, `2,"recordingIds":["sun-live","sun-live"]`),
		"blankRecordingID": change("sun-live", ""),
		"songInsteadOfID":  change("sun-live", "sun"),
		"wrongVersion":     "[" + studioAlbum + "]",
	} {
		t.Run(name, func(t *testing.T) {
			writeInput(t, albums, input)
			if _, err := Publish(in, albums, db, out); err == nil {
				t.Fatal("invalid album list was published")
			}
			if !bytes.Equal(previous, readOutput(t, out)) {
				t.Fatal("failed validation changed the published JSON")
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
		t.Fatalf("expected original recording after rollback, got %q: %v", id, err)
	}
}
