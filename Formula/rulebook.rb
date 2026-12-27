class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.21.2"
  license "MIT"

  on_macos do
    depends_on arch: :arm64
    url "https://github.com/heyJordanParker/rulebook/releases/download/v0.21.2/rulebook-darwin-arm64"
    sha256 "6a5191f82640c105c3358687de234c4235aaddc1a94c43924b69382c63050d65"
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.21.2/rulebook-linux-arm64"
      sha256 "af1bcd9a840e3f1987319815f88aef94df7e5f1cc4380db32bfd8bbbf61e278c"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.21.2/rulebook-linux-x64"
      sha256 "ee0cfd9384abaa21aa469ee4d2fb6c6679ee2d70b24388313735da58df43fe69"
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
