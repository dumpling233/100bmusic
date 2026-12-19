package catalog

import (
	"bytes"
	"compress/gzip"
	"errors"
	"fmt"
	"os"
)

const gzipMarker = "100B Music catalog"

func gzipCatalog(raw []byte) ([]byte, error) {
	var buf bytes.Buffer
	writer, err := gzip.NewWriterLevel(&buf, gzip.BestCompression)
	if err != nil {
		return nil, err
	}
	// Keep gzip's zero timestamp so identical snapshots produce identical files.
	writer.Comment = gzipMarker
	if _, err := writer.Write(raw); err != nil {
		return nil, err
	}
	if err := writer.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// A plain-only invocation may not silently leave an older managed copy behind.
// Never change another tool's files just because they share our suffix.
func checkGzipSibling(path string) error {
	info, err := os.Stat(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() {
		return nil
	}
	file, err := os.Open(path)
	if err != nil {
		return err
	}
	defer file.Close()
	reader, err := gzip.NewReader(file)
	if err != nil {
		return nil // Not a gzip file produced by this publisher.
	}
	defer reader.Close()
	if reader.Comment == gzipMarker {
		return fmt.Errorf("已有压缩曲库 %s，请加 -gzip 一并更新", path)
	}
	return nil
}

func installCatalog(output, plain, compressed string) error {
	gz := output + ".gz"
	// A reader prefers gzip. Retire the previous copy while replacing the
	// canonical JSON so the two URLs never expose mismatched releases.
	var previous string
	if plain != "" && compressed != "" {
		err := replaceCatalog(gz, compressed+".old")
		if err == nil {
			previous = compressed + ".old"
		} else if !errors.Is(err, os.ErrNotExist) {
			return err
		}
	}
	if plain != "" {
		if err := replaceCatalog(plain, output); err != nil {
			if previous != "" {
				return errors.Join(err, replaceCatalog(previous, gz))
			}
			return err
		}
	}
	if previous != "" {
		if err := os.Remove(previous); err != nil {
			return err
		}
	}
	// If this rename fails, the regular JSON remains the working fallback.
	if compressed != "" {
		return replaceCatalog(compressed, gz)
	}
	return nil
}
