package main

import "C"
import (
	"context"
	"fmt"
	"net"
	"os"
	"time"

	"github.com/microsoft/typescript-go/internal/bundled"
	"github.com/microsoft/typescript-go/internal/lsp"
	"github.com/microsoft/typescript-go/internal/vfs/osvfs"
)

//export Serve
func Serve(socket *C.char, cwd *C.char) {
	path, dir := C.GoString(socket), C.GoString(cwd)
	seen = &seenFS{FS: osvfs.FS()}
	go func() {
		conn, err := net.Dial("unix", path)
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			return
		}
		s := lsp.NewServer(&lsp.ServerOptions{In: lsp.ToReader(conn), Out: lsp.ToWriter(conn), Err: os.Stderr, Cwd: dir, FS: bundled.WrapFS(seen), DefaultLibraryPath: bundled.LibPath(), TypingsLocation: "", ProgressDelay: 250 * time.Millisecond})
		if err := s.Run(context.Background()); err != nil {
			fmt.Fprintln(os.Stderr, "run", err)
		}
	}()
}

func main() {}
