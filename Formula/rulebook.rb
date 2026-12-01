class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.12.1"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.12.1/rulebook-darwin-arm64"
      sha256 "b9941432235b95f4c61a510444eb1dfffa9a65114717d65e8f91ccfc5846ead6"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.12.1/rulebook-darwin-x64"
      sha256 "14d865ad81eabeeda68ed248cf99b5e25fddbc310a4aac6bec4c29bf5b236781"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.12.1/rulebook-linux-arm64"
      sha256 "67630f538f36462780f88bc0dffd5696d16e9015e257627b735ce0146cf50ac1"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.12.1/rulebook-linux-x64"
      sha256 "89b2e1d7fcdeec5ebdf19103db761b15583049391a7b806a61026cc2511fd293"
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
