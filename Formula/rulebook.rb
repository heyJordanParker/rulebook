class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.19.6"
  license "MIT"

  on_macos do
    depends_on arch: :arm64
    url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.6/rulebook-darwin-arm64"
    sha256 "a873e7dc22a0d758b9548ba497b9d70194effb0ea64445e46250a961599ac347"
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.6/rulebook-linux-arm64"
      sha256 "8faa3bda5df021f9ca37b77f55651518e391b0b3680f7dad18cbcf86a9a2b008"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.6/rulebook-linux-x64"
      sha256 "3ade00be4d41e75a3b6ec2b5802568a01bef91ad9f804f1cc522b14e3be93d79"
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
