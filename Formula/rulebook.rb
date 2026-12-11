class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.14.0"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.0/rulebook-darwin-arm64"
      sha256 "552aa831d3dd0317505b17df42d3a19640c14f6d63b42e155af4643de4d2605c"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.0/rulebook-darwin-x64"
      sha256 "f88ef904fc72daa7b5a59ac833b8058b169fe6c1555922cf958e8fcb75ec67d0"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.0/rulebook-linux-arm64"
      sha256 "2cb9b8aba412cb70435b53f5ef7910a423b28cd8a7de08d001dd338f689c7128"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.0/rulebook-linux-x64"
      sha256 "de067f4c47db95260d5daff54558176bc919cef4a1a6b4ccee821dd9ffeec129"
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
