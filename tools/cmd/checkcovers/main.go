// Command checkcovers checks public cover references without fetching artwork.
package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

type cover struct {
	Artist   string `json:"artist"`
	Album    string `json:"album"`
	Year     int    `json:"year"`
	CoverArt string `json:"coverArt"`
}

type result struct {
	cover
	Status     string `json:"status"`
	HTTPStatus int    `json:"httpStatus,omitempty"`
	Error      string `json:"error,omitempty"`
}

var (
	reference      = regexp.MustCompile(`^release(-group)?/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$`)
	appleReference = regexp.MustCompile(`^apple/[A-Za-z][A-Za-z0-9]*(?:/[A-Za-z0-9._-]+)+\.(?:jpg|jpeg|png)$`)
)

func validCover(ref string) bool {
	if reference.MatchString(ref) {
		return true
	}
	if len(ref) > 240 || !appleReference.MatchString(ref) {
		return false
	}
	for _, seg := range strings.Split(ref, "/")[1:] {
		if seg == "." || seg == ".." {
			return false
		}
	}
	return true
}

func coverURL(ref string) string {
	if path, ok := strings.CutPrefix(ref, "apple/"); ok {
		return "https://is1-ssl.mzstatic.com/image/thumb/" + path + "/300x300bb.jpg"
	}
	return "https://coverartarchive.org/" + ref + "/front-250"
}

func parse(raw []byte) ([]cover, error) {
	var entries []cover
	decoder := json.NewDecoder(bytes.NewReader(bytes.TrimPrefix(raw, []byte("\ufeff"))))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&entries); err != nil {
		return nil, err
	}
	if entries == nil || decoder.Decode(new(any)) != io.EOF {
		return nil, errors.New("输入必须是单个 JSON 数组")
	}
	for i, c := range entries {
		if strings.TrimSpace(c.Artist) == "" || strings.TrimSpace(c.Album) == "" ||
			c.Year < 1000 || c.Year > 9999 || !validCover(c.CoverArt) {
			return nil, fmt.Errorf("第 %d 项的艺人、专辑、年份或封面编号无效", i+1)
		}
	}
	return entries, nil
}

func redirect(req *http.Request, via []*http.Request) error {
	u := req.URL
	host := strings.ToLower(u.Hostname())
	origin := strings.ToLower(via[0].URL.Hostname())
	if len(via) > 5 || req.Method != http.MethodHead || u.Scheme != "https" ||
		u.User != nil || (u.Port() != "" && u.Port() != "443") {
		return http.ErrUseLastResponse
	}
	if origin == "is1-ssl.mzstatic.com" {
		if host != "mzstatic.com" && !strings.HasSuffix(host, ".mzstatic.com") {
			return http.ErrUseLastResponse
		}
		return nil
	}
	if host != "archive.org" && !strings.HasSuffix(host, ".archive.org") {
		return http.ErrUseLastResponse
	}
	return nil
}

func probe(client *http.Client, c cover) result {
	r := result{cover: c, Status: "invalid"}
	res, err := client.Head(coverURL(c.CoverArt))
	if err != nil {
		r.Status, r.Error = "temporary", err.Error()
		return r
	}
	defer res.Body.Close()
	r.HTTPStatus = res.StatusCode
	switch {
	case res.StatusCode == http.StatusOK:
		media, _, err := mime.ParseMediaType(res.Header.Get("Content-Type"))
		if err == nil && strings.HasPrefix(media, "image/") {
			r.Status = "ok"
			return r
		}
		r.Error = "响应缺少有效的图片类型"
	case res.StatusCode == http.StatusNotFound || res.StatusCode == http.StatusGone:
		r.Status, r.Error = "missing", "封面不存在"
	case res.StatusCode == http.StatusRequestTimeout || res.StatusCode == http.StatusTooManyRequests || res.StatusCode >= 500:
		r.Status, r.Error = "temporary", "服务暂不可用或请求受限"
	default:
		r.Error = "意外的响应状态或不支持的重定向"
	}
	return r
}

// Rate limit starts independently of how long previous requests take.
func check(client *http.Client, entries []cover, interval time.Duration) []result {
	out := make([]result, len(entries))
	slots := make(chan struct{}, 4)
	var wg sync.WaitGroup
	for i, c := range entries {
		if i > 0 {
			time.Sleep(interval)
		}
		slots <- struct{}{}
		wg.Go(func() {
			defer func() { <-slots }()
			out[i] = probe(client, c)
		})
	}
	wg.Wait()
	return out
}

func run(input, report string, client *http.Client, interval time.Duration) error {
	raw, err := os.ReadFile(input)
	if err != nil {
		return err
	}
	entries, err := parse(raw)
	if err != nil {
		return err
	}
	target, err := filepath.Abs(report)
	if err != nil {
		return err
	}
	temp, err := filepath.Abs("../.temp")
	if err != nil {
		return err
	}
	if filepath.Dir(target) != temp || filepath.Ext(target) != ".json" {
		return errors.New("请在项目 .temp 目录下指定新的 JSON 报告文件")
	}
	if err := os.MkdirAll(temp, 0755); err != nil {
		return err
	}
	if info, err := os.Lstat(temp); err != nil || !info.IsDir() {
		return errors.New("项目 .temp 必须为真实目录")
	}
	if _, err := os.Lstat(target); !errors.Is(err, os.ErrNotExist) {
		return errors.New("报告路径已存在或不可用，请指定新文件")
	}

	rows := check(client, entries, interval)
	// Exclusive creation protects the input and any file created during a run.
	f, err := os.OpenFile(target, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return err
	}
	encoder := json.NewEncoder(f)
	encoder.SetIndent("", "  ")
	return errors.Join(encoder.Encode(rows), f.Close())
}

func main() {
	input := flag.String("in", "../data/covers.json", "待核对的封面映射")
	report := flag.String("report", "../.temp/cover-check.json", "项目 .temp 下的新报告文件")
	flag.Parse()
	if flag.NArg() != 0 {
		flag.Usage()
		os.Exit(2)
	}
	client := &http.Client{Timeout: 12 * time.Second, CheckRedirect: redirect}
	if err := run(*input, *report, client, 650*time.Millisecond); err != nil {
		fmt.Fprintln(os.Stderr, "封面检查失败：", err)
		os.Exit(1)
	}
	fmt.Println("已生成封面检查报告", *report)
}
