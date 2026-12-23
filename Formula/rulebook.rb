class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.18.6"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.6/rulebook-darwin-arm64"
      sha256 "32a96e495027e6675386fe4937af6a3356fcf4c6e65bfd2ae4e9aed878c2cc9d"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.6/rulebook-darwin-x64"
      sha256 "6ccdee60801669ddf577e0f0eb121118254e1e7bf832205face720fc5a4dcafe"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.6/rulebook-linux-arm64"
      sha256 "1eedbf3260ba1bd3a362a450f766860d7b10ed5543ca5db7d103787861765e35"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.6/rulebook-linux-x64"
      sha256 "a2fbe70a58d41d9f46ebde22305a1c10091cf76aad4f189e48f8e69ddb653237"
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
