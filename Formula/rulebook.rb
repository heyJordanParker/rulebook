class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.19.3"
  license "MIT"

  on_macos do
    depends_on arch: :arm64
    url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.3/rulebook-darwin-arm64"
    sha256 "f38969a5d5ee43fb4b836bac2cf573e4f5665f317c1bd22025b7f951f32b4cc1"
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.3/rulebook-linux-arm64"
      sha256 "ab5262327a81acbbc1bed15a290bcaf29b5d2fcbcbf108f57f81b05e9f25039b"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.3/rulebook-linux-x64"
      sha256 "4104bb6858061174e21ee8b9701db1c6a1db293bce97540e2df54a8472d8de37"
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
