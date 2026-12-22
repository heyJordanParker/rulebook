class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.18.2"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.2/rulebook-darwin-arm64"
      sha256 "b3b03fc55001370043c7d3a0dd86692c3d5b50e58a215118a9d9e25def6e60e5"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.2/rulebook-darwin-x64"
      sha256 "440807a453371fe66170e315756727fd435c39bff7c97a13db98fb4170b021ea"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.2/rulebook-linux-arm64"
      sha256 "33a0755a0f7312ca21910c26d881364c86fbc511e8fa8090fee52366d25fa33e"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.2/rulebook-linux-x64"
      sha256 "ba1fc666c222d07deef58c03f463fc79fa3ce089c04c75db222f40297c191379"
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
