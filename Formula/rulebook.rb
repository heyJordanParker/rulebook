class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.18.7"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.7/rulebook-darwin-arm64"
      sha256 "5ab7324d41f74faf3723f8ac87db75f9bb777aec87aad8dee35427892b1c3fa9"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.7/rulebook-darwin-x64"
      sha256 "5d9bc1303bc851430e5bb7a4aaea294308198344c7e0e5d2838f94798470af49"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.7/rulebook-linux-arm64"
      sha256 "9371fc2397c30ace503fb813528abccec25c3f7da66f78e080162bbda47c8428"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.7/rulebook-linux-x64"
      sha256 "0cdf3e97f3527a45c688bfca4b58e157026aaf1fd297667488831984672a173d"
    end
  end

  def install
    bin.install Dir["rulebook-*"].fetch(0) => "rulebook"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/rulebook --version")
    system "git", "init", "--quiet"
    (testpath/"rulebook.config.ts").write "export default { plugins: { app: './rules' } }\n"
    (testpath/"rules/block-git-stash.yml").write "description: Don't stash.\nfiles: ['@command']\ncommand: git stash\n"
    assert_match "app/block-git-stash", shell_output("#{bin}/rulebook check --command 'git stash'", 1)
  end
end
