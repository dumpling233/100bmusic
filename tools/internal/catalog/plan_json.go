package catalog

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"
)

// Reject ambiguous plan entries before selecting any tracks.
func decodeCatalogInput(raw []byte, dest any) error {
	if !utf8.Valid(raw) || !json.Valid(raw) {
		return errors.New("需要有效的 UTF-8 JSON")
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dest); err != nil {
		return err
	}
	return checkInputValue(json.NewDecoder(bytes.NewReader(raw)))
}

// The typed decoder has already established the shape and syntax.
func checkInputValue(dec *json.Decoder) error {
	token, err := dec.Token()
	if err != nil {
		return err
	}
	switch token {
	case nil, "":
		return errors.New("字段不能为 null 或空字符串，可选字段请省略")
	case json.Delim('{'), json.Delim('['):
		seen := make(map[string]bool)
		for dec.More() {
			if token == json.Delim('{') {
				key, err := dec.Token()
				if err != nil {
					return err
				}
				name := key.(string)
				if name == "" || strings.HasPrefix(name, "0") || strings.HasPrefix(name, "+") {
					return fmt.Errorf("字段名或曲序无效 %q", name)
				}
				folded := strings.ToLower(name)
				if seen[folded] {
					return fmt.Errorf("字段 %q 重复", name)
				}
				seen[folded] = true
			}
			if err := checkInputValue(dec); err != nil {
				return err
			}
		}
		_, err = dec.Token()
	}
	return err
}
