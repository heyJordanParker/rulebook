class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.21.1"
  license "MIT"

  on_macos do
    depends_on arch: :arm64
    url "https://github.com/heyJordanParker/rulebook/releases/download/v0.21.1/rulebook-darwin-arm64"
    sha256 "ed0f362966b2ff3d889a54d95ce538e0649964ea2fedb5709dada732e015da95"
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.21.1/rulebook-linux-arm64"
      sha256 "89a285efad409b672e0d65ff7523b0157838f0d459bb602d5d44026dc0dd1306"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.21.1/rulebook-linux-x64"
      sha256 "46a13b563a2cafca90d327d9e92bfd3422abe69f821a521da04a991626714c83"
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
