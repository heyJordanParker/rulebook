class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.22.0"
  license "MIT"

  on_macos do
    depends_on arch: :arm64
    url "https://github.com/heyJordanParker/rulebook/releases/download/v0.22.0/rulebook-darwin-arm64"
    sha256 "6939fe42f6513b1ef78876120e008610d2296ea7b903224eecef8cd23c88debb"
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.22.0/rulebook-linux-arm64"
      sha256 "10e5005e2087249bbb9716b2432c0108bcf830045f8d1314b11c74d9f7869e29"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.22.0/rulebook-linux-x64"
      sha256 "2d03acb1df6618c92725973bc26ca7f8f9a26ea75057a2c99f6aadd9204c4b2b"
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
