// Command ingest prepares a reviewed catalog candidate without publishing it.
package main

import (
	"flag"
	"fmt"
	"os"

	"100bmusic/tools/internal/catalog"
)

func main() {
	plan := flag.String("plan", "", "发行版策划 JSON 文件")
	input := flag.String("in", "../data/recordings.csv", "现有十二列曲库 CSV 文件")
	albums := flag.String("albums", "../data/albums.json", "现有专辑清单 JSON 文件")
	out := flag.String("out", "", "新候选目录，内容不一致时禁止覆盖")
	var opts catalog.IngestOptions
	flag.StringVar(&opts.CacheDir, "cache", "", "可复用的 Apple Lookup 原始响应目录，默认不缓存")
	flag.BoolVar(&opts.Refresh, "refresh", false, "配合 -cache，每个地区和发行版重新请求一次")
	flag.BoolVar(&opts.Offline, "offline", false, "仅使用计划中的 source 和已有缓存，禁止联网")
	flag.Parse()
	if *plan == "" || *out == "" || flag.NArg() != 0 {
		flag.Usage()
		os.Exit(2)
	}

	stats, err := catalog.IngestWithOptions(*plan, *input, *albums, *out, opts)
	if err != nil {
		fmt.Fprintln(os.Stderr, "扩库失败：", err)
		os.Exit(1)
	}
	fmt.Printf("候选目录 %s\n新增 %d 首歌曲、%d 条录音、%d 张完整专辑。复用录音 %d 次，为已有录音增加 %d 个专题关联。\n",
		*out, stats.NewSongs, stats.NewRecordings, stats.NewAlbums, stats.Reused, stats.NewThemes)
	fmt.Printf("在线请求 %d 次，命中缓存 %d 次。候选目录中 review.json 供核对配额与版本，latest.json 记录本批新增录音。\n", stats.Fetched, stats.CacheHits)
}
