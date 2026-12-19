// Command catalog publishes recordings and ordered album targets together.
package main

import (
	"flag"
	"fmt"
	"os"

	"100bmusic/tools/internal/catalog"
)

func main() {
	input := flag.String("in", "../data/recordings.csv", "UTF-8 曲库 CSV 文件")
	albums := flag.String("albums", "../data/albums.json", "UTF-8 专辑曲目清单 JSON 文件")
	latest := flag.String("latest", "", "可选的本期上新录音 ID 数组 JSON 文件")
	covers := flag.String("covers", "", "可选的发行版封面编号清单 JSON 文件")
	database := flag.String("db", "../.temp/catalog.db", "可重建的 SQLite 曲库快照")
	output := flag.String("out", "../web/public/catalog.json", "静态曲库 JSON 文件")
	withGzip := flag.Bool("gzip", false, "同时生成同目录的 <输出文件>.gz")
	shardSize := flag.Int("shard-size", 0, "每个详情分片的录音数，0 表示只发布完整曲库")
	flag.Parse()
	if flag.NArg() > 0 {
		flag.Usage()
		os.Exit(2)
	}

	n, err := catalog.PublishWithOptions(*input, *albums, *database, *output, catalog.PublishOptions{
		Gzip: *withGzip, ShardSize: *shardSize, Latest: *latest, Covers: *covers,
	})
	if err != nil {
		fmt.Fprintln(os.Stderr, "发布失败：", err)
		os.Exit(1)
	}
	fmt.Printf("已发布 %d 个录音版本至 %s\n", n, *output)
	if *shardSize > 0 {
		fmt.Printf("已生成轻量索引、搜索文件与 %d 个详情分片\n", 1 + (n-1) / *shardSize)
	}
	if *withGzip {
		fmt.Printf("已生成压缩版 %s.gz\n", *output)
	}
}
