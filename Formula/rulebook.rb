class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.19.7"
  license "MIT"

  on_macos do
    depends_on arch: :arm64
    url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.7/rulebook-darwin-arm64"
    sha256 "ac7c4f5c45c3d5c7df98aa48455c2292ca66d32c81798438c6f566d16f9be046"
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.7/rulebook-linux-arm64"
      sha256 "7f9b5c7c66a142d86673f621e21427ea87cd7e9bf781610f15e64b15343a0e2b"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.7/rulebook-linux-x64"
      sha256 "837adec6ca19c283fb84ddb5bd345fe4cc2c603b7ce946102e215471a0c2a9bb"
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
