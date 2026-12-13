class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.14.5"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.5/rulebook-darwin-arm64"
      sha256 "1e4ab0a3e68e4118bfed4084397099ce4a24bcce5eb477060ca2bbbca8c7ae2f"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.5/rulebook-darwin-x64"
      sha256 "3bf2596056971e27cc80de171ad5ef04faeab00dfd5dc717a118175bcfd04969"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.5/rulebook-linux-arm64"
      sha256 "7eb491a2e497c454153abd247206e00c49ea3eca36aa4e3bf3dfdbec00ca5059"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.5/rulebook-linux-x64"
      sha256 "af5b600cf40945af5e7ffa37aec57b4752fad74dd2d058d85c9fcbc5bc70383b"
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
