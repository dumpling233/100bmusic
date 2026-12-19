package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

const (
	uuid      = "76df3287-6cda-33eb-8e9a-044b5e15ffdd"
	applePath = "apple/Music125/v4/10/ba/77/10ba77f4-47ae-8cb6-2913-cf49b78452b5/1..jpg"
)

func example() cover {
	return cover{"Music", "Album", 2024, "release/" + uuid}
}

func TestParse(t *testing.T) {
	good := `[{"artist":"Music","album":"Album","year":2024,"coverArt":"release/` + uuid + `"}]`
	appleGood := `[{"artist":"Music","album":"Album","year":2024,"coverArt":"` + applePath + `"}]`
	for _, raw := range []string{good, appleGood, "\ufeff" + strings.Replace(good, "release/", "release-group/", 1), "[]"} {
		if _, err := parse([]byte(raw)); err != nil {
			t.Fatal(err)
		}
	}
	for _, raw := range []string{"null", "{}", "[null]", good + "[]",
		strings.Replace(good, "Music", "   ", 1), strings.Replace(good, "2024", "99", 1),
		strings.Replace(good, uuid, "1234", 1), strings.Replace(good, uuid, uuid+"?x", 1),
		strings.Replace(good, uuid, strings.ToUpper(uuid), 1),
		strings.Replace(good, "release/", "https://example.org/", 1),
		strings.Replace(good, "release/", "../release/", 1),
		strings.Replace(good, "release/", "artist/", 1),
		strings.Replace(good, "release/", "release/../", 1),
		strings.Replace(appleGood, "1..jpg", "../a.jpg", 1),
		strings.Replace(appleGood, "1..jpg", "a.gif", 1),
		strings.Replace(appleGood, "apple/", "APPLE/", 1),
		strings.Replace(good, "artist", "other", 1)} {
		if _, err := parse([]byte(raw)); err == nil {
			t.Errorf("accepted %q", raw)
		}
	}
}

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(req *http.Request) (*http.Response, error) { return f(req) }

func client(fn transport) *http.Client {
	return &http.Client{Transport: fn, CheckRedirect: redirect, Timeout: time.Second}
}

func response(code int, contentType string) *http.Response {
	res := &http.Response{StatusCode: code, Header: make(http.Header), Body: http.NoBody}
	res.Header.Set("Content-Type", contentType)
	return res
}

func TestProbe(t *testing.T) {
	for _, tt := range []struct {
		code   int
		mime   string
		status string
	}{
		{200, "image/jpeg", "ok"}, {200, "Image/PNG; charset=utf-8", "ok"},
		{200, "text/html", "invalid"}, {200, "", "invalid"}, {403, "", "invalid"},
		{404, "", "missing"}, {410, "", "missing"}, {429, "", "temporary"},
		{408, "", "temporary"}, {503, "", "temporary"}, {0, "", "temporary"},
	} {
		got := probe(client(func(req *http.Request) (*http.Response, error) {
			if req.Method != "HEAD" || req.URL.String() != "https://coverartarchive.org/release/"+uuid+"/front-250" {
				t.Fatal(req)
			}
			if tt.code == 0 {
				return nil, errors.New("network error")
			}
			return response(tt.code, tt.mime), nil
		}), example())
		if got.Status != tt.status || got.HTTPStatus != tt.code || (got.Error == "") != (tt.status == "ok") {
			t.Errorf("probe %v: %+v", tt, got)
		}
	}
	got := probe(client(func(req *http.Request) (*http.Response, error) {
		want := "https://is1-ssl.mzstatic.com/image/thumb/" + strings.TrimPrefix(applePath, "apple/") + "/300x300bb.jpg"
		if req.Method != "HEAD" || req.URL.String() != want {
			t.Fatalf("unexpected apple url: %s", req.URL.String())
		}
		return response(200, "image/jpeg"), nil
	}), cover{"Music", "Album", 2024, applePath})
	if got.Status != "ok" || got.HTTPStatus != 200 {
		t.Fatalf("unexpected apple probe result: %+v", got)
	}
}

func TestRedirect(t *testing.T) {
	for _, target := range []string{
		"https://archive.org/a", "https://ia1.us.archive.org/b",
		"http://archive.org/a", "https://notarchive.org/a", "https://archive.org.example.com/a",
		"https://user@archive.org/a", "https://archive.org:444/a", "https://127.0.0.1/a",
	} {
		allowed := target == "https://archive.org/a" || target == "https://ia1.us.archive.org/b"
		calls := 0
		got := probe(client(func(req *http.Request) (*http.Response, error) {
			calls++
			if req.Method != "HEAD" {
				t.Fatal(req.Method)
			}
			if calls == 1 {
				res := response(307, "text/plain")
				res.Header.Set("Location", target)
				return res, nil
			}
			return response(200, "image/jpeg"), nil
		}), example())
		if allowed && (calls != 2 || got.Status != "ok") || !allowed && (calls != 1 || got.Status != "invalid") {
			t.Errorf("%s: %d requests, %+v", target, calls, got)
		}
	}
}

func TestRunOrderedAndExclusive(t *testing.T) {
	root := t.TempDir()
	work := filepath.Join(root, "tools")
	if err := os.Mkdir(work, 0755); err != nil {
		t.Fatal(err)
	}
	t.Chdir(work)
	input, report := "covers.json", "../.temp/check.json"
	entries := []cover{example(), example()}
	entries[1].Album = "Second"
	entries[1].CoverArt = "release-group/" + uuid
	raw, _ := json.Marshal(entries)
	if err := os.WriteFile(input, raw, 0600); err != nil {
		t.Fatal(err)
	}
	var calls atomic.Int32
	second := make(chan struct{})
	fake := client(func(req *http.Request) (*http.Response, error) {
		calls.Add(1)
		if strings.HasPrefix(req.URL.Path, "/release-group/") {
			close(second)
			return response(404, ""), nil
		}
		select {
		case <-second:
			return response(200, "image/jpeg"), nil
		case <-req.Context().Done():
			return nil, req.Context().Err()
		}
	})
	if err := run(input, report, fake, 0); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(report)
	if err != nil {
		t.Fatal(err)
	}
	var results []result
	if err := json.Unmarshal(data, &results); err != nil || len(results) != 2 ||
		results[0].cover != entries[0] || results[0].Status != "ok" ||
		results[1].cover != entries[1] || results[1].Status != "missing" {
		t.Fatalf("unexpected report %s", data)
	}
	for _, path := range []string{input, report, "../.temp/../data/new.json", "../.temp/check.csv"} {
		if err := run(input, path, fake, 0); err == nil {
			t.Errorf("allowed unsafe output %s", path)
		}
	}
	if calls.Load() != 2 {
		t.Fatal("unsafe output should fail before making requests")
	}
}

func TestConcurrencyBound(t *testing.T) {
	var active atomic.Int32
	fake := client(func(req *http.Request) (*http.Response, error) {
		if active.Add(1) > 4 {
			t.Error("too many active requests")
		}
		defer active.Add(-1)
		time.Sleep(time.Millisecond)
		return response(200, "image/jpeg"), nil
	})
	entries := make([]cover, 12)
	for i := range entries {
		entries[i] = example()
		entries[i].Album = fmt.Sprint(i)
	}
	for i, res := range check(fake, entries, 0) {
		if res.cover != entries[i] || res.Status != "ok" {
			t.Errorf("unexpected result %d: %+v", i, res)
		}
	}
}
