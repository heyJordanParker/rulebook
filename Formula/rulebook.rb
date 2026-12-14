class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.14.7"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.7/rulebook-darwin-arm64"
      sha256 "593545efbad703340509e4fd6c187cd659d79a648e7d28d8e9b01e8aae6d3fa0"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.7/rulebook-darwin-x64"
      sha256 "3614f4b4a33ce63e21487a1ce6ea22aa10079c6d378ef5cef3047ea4a90f6619"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.7/rulebook-linux-arm64"
      sha256 "c350e073e4c41b0acb0b0f4e00d329c27746be11f51e8eda749afff5a714f99b"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.7/rulebook-linux-x64"
      sha256 "ac4633de117eb147526b3bed7008c90c1b51ffa95fa5c8d6ad9545f3042d7125"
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
