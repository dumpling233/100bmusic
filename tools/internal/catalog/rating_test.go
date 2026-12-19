package catalog

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

func TestPopularityAndTierPublishAndShards(t *testing.T) {
	f := setupShards(t)
	hdr := strings.TrimSpace(header) + ",appleMusic,genre,region,popularity,tier\n"
	row1 := strings.TrimSpace(studio) + ",cn/535824738,流行,中国台湾,172,SEC\n"
	row2 := strings.TrimSpace(live) + ",cn/535913714,流行,中国台湾,112,SR\n"
	writeInput(t, f.in, hdr+row1+row2)

	index := f.publish(t, 1, true)
	if len(index.Entries) != 2 {
		t.Fatalf("expected 2 entries, got %d", len(index.Entries))
	}
	if index.Entries[0].Popularity != 172 || index.Entries[0].Tier != "SEC" {
		t.Fatalf("unexpected entry 0 rating: %+v", index.Entries[0])
	}
	if index.Entries[1].Popularity != 112 || index.Entries[1].Tier != "SR" {
		t.Fatalf("unexpected entry 1 rating: %+v", index.Entries[1])
	}

	var full catalog
	if err := json.Unmarshal(readOutput(t, f.out), &full); err != nil {
		t.Fatal(err)
	}
	if full.Recordings[0].Popularity != 172 || full.Recordings[0].Tier != "SEC" {
		t.Fatalf("full catalog missing rating: %+v", full.Recordings[0])
	}

	// Reject invalid tier or out-of-range popularity without overwriting previous catalog.
	for name, bad := range map[string]string{
		"badTier":    hdr + strings.TrimSpace(studio) + ",cn/535824738,流行,中国台湾,150,SSS\n",
		"zeroPop":    hdr + strings.TrimSpace(studio) + ",cn/535824738,流行,中国台湾,0,SR\n",
		"highPop":    hdr + strings.TrimSpace(studio) + ",cn/535824738,流行,中国台湾,201,SEC\n",
		"conflictRt": hdr + row1 + strings.Replace(strings.Replace(row1, "mandarin", "asia", 1), ",172,SEC", ",160,UR", 1),
	} {
		t.Run(name, func(t *testing.T) {
			badIn := filepath.Join(t.TempDir(), "bad.csv")
			writeInput(t, badIn, bad)
			if _, err := Publish(badIn, f.albums, filepath.Join(t.TempDir(), "c.db"), filepath.Join(t.TempDir(), "c.json")); err == nil {
				t.Fatalf("expected error for %s", name)
			}
		})
	}
}
