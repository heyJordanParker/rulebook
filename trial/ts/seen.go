package main

import "C"
import (
	"os"
	"strconv"
	"strings"
	"sync"

	"github.com/microsoft/typescript-go/internal/vfs"
)

type state struct{ stamp, size int64 }

type seenFS struct {
	vfs.FS
	paths sync.Map
}

var seen *seenFS

func stateOf(path string) state {
	info, err := os.Stat(path)
	if err != nil {
		return state{}
	}
	if info.IsDir() {
		return state{info.ModTime().UnixNano(), -1}
	}
	return state{info.ModTime().UnixNano(), info.Size() + 1}
}

func (f *seenFS) see(path string) {
	if strings.HasPrefix(path, "/") {
		if _, ok := f.paths.Load(path); !ok {
			f.paths.LoadOrStore(path, stateOf(path))
		}
	}
}
func (f *seenFS) FileExists(path string) bool { f.see(path); return f.FS.FileExists(path) }
func (f *seenFS) ReadFile(path string) (string, bool) { f.see(path); return f.FS.ReadFile(path) }
func (f *seenFS) DirectoryExists(path string) bool { f.see(path); return f.FS.DirectoryExists(path) }
func (f *seenFS) GetAccessibleEntries(path string) vfs.Entries { f.see(path); return f.FS.GetAccessibleEntries(path) }

//export Changed
func Changed() *C.char {
	var paths []string
	seen.paths.Range(func(k, _ any) bool { paths = append(paths, k.(string)); return true })
	out := make([]string, 8)
	var wg sync.WaitGroup
	for w := range 8 {
		wg.Go(func() {
			var b strings.Builder
			for i := w; i < len(paths); i += 8 {
				old, _ := seen.paths.Load(paths[i])
				now := stateOf(paths[i])
				if now == old.(state) {
					continue
				}
				seen.paths.Store(paths[i], now)
				kind := 2
				if old.(state) == (state{}) {
					kind = 1
				} else if now == (state{}) {
					kind = 3
				}
				b.WriteString(strconv.Itoa(kind) + paths[i] + "\n")
			}
			out[w] = b.String()
		})
	}
	wg.Wait()
	return C.CString(strconv.Itoa(len(paths)) + "\n" + strings.Join(out, ""))
}
