class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.13.7"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.7/rulebook-darwin-arm64"
      sha256 "3819c347891af2011451b342b507f8c1c1aa0096c3bc8e867d843cd80b7ac64d"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.7/rulebook-darwin-x64"
      sha256 "e4212ffdd59a7a0d5c0cefb091ab3ade0c50a1bfc80789210a00790213b4a760"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.7/rulebook-linux-arm64"
      sha256 "d509c1aa95e5b0fd8e0a4f99735816ffd5b05094061237bb5ead59d52f8c1171"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.7/rulebook-linux-x64"
      sha256 "49b3c58a58819d5b449300e877c8b283a96d24987ca3235d8f83da09000671d5"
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
