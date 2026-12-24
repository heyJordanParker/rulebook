use std::ffi::{CStr, c_char};

/// # Safety
/// `path` is a nul-terminated path of a listening unix socket.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn serve(path: *const c_char) {
    let path = unsafe { CStr::from_ptr(path) }.to_string_lossy().into_owned();
    std::thread::spawn(move || {
        let (changes, seen) = crossbeam::channel::unbounded();
        std::thread::spawn(move || for _ in seen {});
        tokio::runtime::Builder::new_multi_thread().enable_all().build().unwrap().block_on(async move {
            let (input, output) = tokio::net::UnixStream::connect(path).await.unwrap().into_split();
            biome_lsp::ServerFactory::new(false, changes).create().accept(input, output).await;
        });
    });
}
