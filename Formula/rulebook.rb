class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.18.1"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.1/rulebook-darwin-arm64"
      sha256 "977ccdec23ac5d5cbbad05dc49dba5371e7c0ffa805ac9908e3f5bc08a7b3ca2"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.1/rulebook-darwin-x64"
      sha256 "b43838e9fbb1f0c3061925fc6ef262c03624b42fc60101da03bd197eba975e97"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.1/rulebook-linux-arm64"
      sha256 "2405d6857ddebef3c479ea586077c77f802e5858ee8a51352d92638c37d535e7"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.1/rulebook-linux-x64"
      sha256 "2b14a84dd3526f8d94f95b75c2948d1f4b904face1ce30564cb1d03607dfe274"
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
