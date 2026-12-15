class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.14.8"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.8/rulebook-darwin-arm64"
      sha256 "dfbb6bbe9ea5fbe4a86c18925e184b98e0ec3adebc91f2784473a731546c6b4e"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.8/rulebook-darwin-x64"
      sha256 "0a3cb0406d682d206a363e1da47cb7e078fd0ba79d741d84b6437b9be60b121c"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.8/rulebook-linux-arm64"
      sha256 "54f4c2895a3a475771b38dccdcbb3a29ddf20bc33e78bf5937158d6f28f2aa28"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.8/rulebook-linux-x64"
      sha256 "710eed96b4d3cc847ab7a4866037569a7cf362905a7d987aa2dce856ea3838d9"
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
