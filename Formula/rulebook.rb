class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.18.0"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.0/rulebook-darwin-arm64"
      sha256 "01576d5da4f661319b5a3925d261892f37e80ed59c4499ebb392397d027ae43c"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.0/rulebook-darwin-x64"
      sha256 "96f6b9b7520fc00c46cbc5f2df6a02418e7c8fc652ada6607b9a609ed81af0c5"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.0/rulebook-linux-arm64"
      sha256 "c71e657f63df80837f8575989f3906dfd55bcb5a4b8eae2cbaefc6ab12e3802b"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.0/rulebook-linux-x64"
      sha256 "b723a1bbd1eb382e9906bf56c0662b6fb07323fe36d52362d453c02aa1f60648"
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
