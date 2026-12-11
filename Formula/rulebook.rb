class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.13.8"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.8/rulebook-darwin-arm64"
      sha256 "8e54a1004cf98513e6cae4ff8837aef8d5ebb8013555db7d0a4e6e845be72e91"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.8/rulebook-darwin-x64"
      sha256 "2cc68fedf789157799e744ed288cda3ecb456ec4f877902419f2b5d496b5a763"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.8/rulebook-linux-arm64"
      sha256 "afcc28767b3119842712abac829c55930fb505c0363fceadf035905951c2636b"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.8/rulebook-linux-x64"
      sha256 "25f66bc65a7ece838de259dd357564badd000151d33a2540faaf8969fc1d7616"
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
