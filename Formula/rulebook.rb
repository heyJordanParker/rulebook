class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.14.4"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.4/rulebook-darwin-arm64"
      sha256 "351ff7548a5c74c9d2981b4f6ea3c4a27415370dea9a286c8f31de2bc13d933c"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.4/rulebook-darwin-x64"
      sha256 "e33375f7186b610efed552895db22412ec016e500f0920ffe7c6fd5e249656f0"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.4/rulebook-linux-arm64"
      sha256 "06d093d9814325dc63bc9da6859d63aacfb214229a6a98d0208d5d12e92e3b30"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.4/rulebook-linux-x64"
      sha256 "02b50fec6b190ad950c9639ea9c8d88c4dcf745be4bac6f36d7b025521910d56"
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
