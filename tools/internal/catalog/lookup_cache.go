package catalog

import (
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// IngestOptions only affect online releases. Explicit sources always win.
type IngestOptions struct {
	CacheDir string
	Refresh  bool
	Offline  bool
}

func (opts IngestOptions) path(p releasePlan) string {
	return filepath.Join(opts.CacheDir, fmt.Sprintf("lookup-%s-%d.json", p.Country, p.CollectionID))
}

func (opts IngestOptions) validate(releases []releasePlan, plan, input, albums, out string) error {
	if opts.Refresh && (opts.Offline || opts.CacheDir == "") {
		return errors.New("-refresh 需要 -cache 且不能与 -offline 同时使用")
	}
	if opts.CacheDir == "" {
		return nil
	}
	root, err := filepath.Abs(opts.CacheDir)
	if err != nil {
		return err
	}
	output, err := filepath.Abs(out)
	if err != nil {
		return err
	}
	// Creating a cache inside the candidate would defeat all-or-nothing installation.
	rel, err := filepath.Rel(output, root)
	if err == nil && filepath.IsLocal(rel) {
		return errors.New("-cache 不能设在候选目录内")
	}
	paths := []string{plan, input, albums, out}
	for _, p := range releases {
		if p.Source != "" {
			paths = append(paths, filepath.Join(filepath.Dir(plan), p.Source))
		}
	}
	reserved := make(map[string]bool)
	for _, path := range paths {
		abs, err := filepath.Abs(path)
		if err != nil {
			return err
		}
		if strings.EqualFold(filepath.Dir(abs), root) {
			reserved[strings.ToLower(filepath.Base(abs))] = true
		}
	}
	for _, p := range releases {
		if p.Source == "" && reserved[filepath.Base(opts.path(p))] {
			return fmt.Errorf("缓存文件与输入或输出路径冲突 %s", opts.path(p))
		}
	}
	return nil
}

type lookupClient struct {
	http      *http.Client
	next      time.Time
	opts      IngestOptions
	refreshed map[string]bool
	cacheHits int
	fetched   int
}

func (p *releasePlan) loadFile(path string) ([]lookupItem, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	raw, err := readLookup(file)
	if err != nil {
		return nil, err
	}
	return p.decodeLookup(raw)
}

func (c *lookupClient) load(dir string, p *releasePlan) ([]lookupItem, error) {
	if p.Source != "" {
		return p.loadFile(filepath.Join(dir, p.Source))
	}
	path := c.opts.path(*p)
	if c.opts.CacheDir != "" {
		info, err := os.Lstat(path)
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			return nil, err
		}
		if err == nil {
			if !info.Mode().IsRegular() {
				return nil, fmt.Errorf("缓存 %s 不是普通文件", path)
			}
			if !c.opts.Refresh || c.refreshed[path] {
				tracks, err := p.loadFile(path)
				if err != nil {
					return nil, fmt.Errorf("缓存 %s 校验失败，请核对计划或用 -refresh 刷新：%w", path, err)
				}
				c.cacheHits++
				return tracks, nil
			}
		}
	}
	if c.opts.Offline {
		return nil, errors.New("离线模式缺少 Lookup 数据，请填写 source 或准备对应的 -cache")
	}

	// Only outbound requests consume the serial rate limit.
	time.Sleep(time.Until(c.next))
	c.next = time.Now().Add(3100 * time.Millisecond)
	url := fmt.Sprintf("https://itunes.apple.com/lookup?id=%d&country=%s&entity=song&limit=200", p.CollectionID, p.Country)
	res, err := c.http.Get(url)
	if err != nil {
		return nil, err
	}
	if res.StatusCode != http.StatusOK {
		res.Body.Close()
		return nil, fmt.Errorf("Apple Lookup 返回 HTTP %d", res.StatusCode)
	}
	raw, err := readLookup(res.Body)
	if err != nil {
		return nil, err
	}
	tracks, err := p.decodeLookup(raw)
	if err != nil {
		return nil, err
	}
	if c.opts.CacheDir != "" {
		if err := saveLookup(path, raw); err != nil {
			return nil, fmt.Errorf("无法保存缓存 %s：%w", path, err)
		}
		if c.opts.Refresh {
			if c.refreshed == nil {
				c.refreshed = make(map[string]bool)
			}
			c.refreshed[path] = true
		}
	}
	c.fetched++
	return tracks, nil
}

// Rename only after the entire response has been validated and flushed.
func saveLookup(path string, raw []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".lookup-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	_, writeErr := tmp.Write(raw)
	if err := errors.Join(writeErr, tmp.Close()); err != nil {
		return err
	}
	return replaceCatalog(tmp.Name(), path)
}
