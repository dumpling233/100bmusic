package catalog

import (
	"bytes"
	"compress/gzip"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func checkGzipOutput(t *testing.T, out string) {
	t.Helper()
	reader, err := gzip.NewReader(bytes.NewReader(readOutput(t, out+".gz")))
	if err != nil {
		t.Fatal(err)
	}
	defer reader.Close()
	raw, err := io.ReadAll(reader)
	if err != nil || !bytes.Equal(raw, readOutput(t, out)) {
		t.Fatalf("gzip does not contain the exact published catalog: %v", err)
	}
}

func TestPublishWithGzip(t *testing.T) {
	dir := t.TempDir()
	in, albums := filepath.Join(dir, "in.csv"), filepath.Join(dir, "albums.json")
	db, out := filepath.Join(dir, "data.db"), filepath.Join(dir, "catalog.json")
	writeInput(t, in, header+studio)
	writeInput(t, albums, "["+studioAlbum+"]")

	// Upgrade an unchanged JSON-only site, then repeat without rewriting gzip.
	if _, err := Publish(in, albums, db, out); err != nil {
		t.Fatal(err)
	}
	if _, err := PublishWithGzip(in, albums, db, out); err != nil {
		t.Fatal(err)
	}
	checkGzipOutput(t, out)
	before, err := os.Stat(out + ".gz")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := PublishWithGzip(in, albums, db, out); err != nil {
		t.Fatal(err)
	}
	after, err := os.Stat(out + ".gz")
	if err != nil || !os.SameFile(before, after) || before.ModTime() != after.ModTime() {
		t.Fatalf("unchanged compressed catalog was rewritten: %v", err)
	}

	// Invalid CSV must leave both published artifacts untouched.
	original := readOutput(t, out)
	writeInput(t, in, header)
	if _, err := PublishWithGzip(in, albums, db, out); err == nil {
		t.Fatal("invalid CSV was published")
	}
	writeInput(t, in, header+studio+live)
	if _, err := Publish(in, albums, db, out); err == nil || !strings.Contains(err.Error(), "-gzip") {
		t.Fatalf("plain-only publication would leave stale gzip: %v", err)
	}
	if !bytes.Equal(original, readOutput(t, out)) {
		t.Fatal("rejected publication changed the JSON")
	}
	checkGzipOutput(t, out)

	if n, err := PublishWithGzip(in, albums, db, out); err != nil || n != 2 {
		t.Fatalf("republish with new recordings: %d, %v", n, err)
	}
	checkGzipOutput(t, out)

	// A corrupt sidecar must be repairable without changing the original JSON.
	writeInput(t, out+".gz", "truncated")
	if _, err := PublishWithGzip(in, albums, db, out); err != nil {
		t.Fatal(err)
	}
	checkGzipOutput(t, out)
}

func TestGzipOutputPathSafety(t *testing.T) {
	dir := t.TempDir()
	out := filepath.Join(dir, "catalog.json")
	in := out + ".gz"
	albums, db := filepath.Join(dir, "albums.json"), filepath.Join(dir, "data.db")
	writeInput(t, in, header+studio)
	writeInput(t, albums, "["+studioAlbum+"]")
	if _, err := PublishWithGzip(in, albums, db, out); err == nil {
		t.Fatal("compressed output could overwrite input")
	}
	if _, err := Publish(in, albums, db, out); err != nil {
		t.Fatal(err)
	}
	if string(readOutput(t, in)) != header+studio {
		t.Fatal("plain-only publication modified an unrelated file")
	}
}

func TestGzipInstallFailure(t *testing.T) {
	dir := t.TempDir()
	out := filepath.Join(dir, "catalog.json")
	plain, compressed := filepath.Join(dir, "new"), filepath.Join(dir, "new.gz")
	writeInput(t, out, "original JSON")
	writeInput(t, out+".gz", "original gzip")

	// Simulate a missing staged file at each rename boundary.
	if err := installCatalog(out, plain, compressed); err == nil {
		t.Fatal("expected plain replacement failure")
	}
	if string(readOutput(t, out)) != "original JSON" || string(readOutput(t, out+".gz")) != "original gzip" {
		t.Fatal("original pair not restored")
	}
	writeInput(t, plain, "updated JSON")
	if err := installCatalog(out, plain, compressed); err == nil {
		t.Fatal("expected gzip replacement failure")
	}
	if _, err := os.Stat(out + ".gz"); !os.IsNotExist(err) || string(readOutput(t, out)) != "updated JSON" {
		t.Fatal("stale gzip served after JSON replacement")
	}
}
