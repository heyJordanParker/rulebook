class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.19.2"
  license "MIT"

  on_macos do
    depends_on arch: :arm64
    url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.2/rulebook-darwin-arm64"
    sha256 "1a3672c23089a9e4aaa5186b80c03ea5db5e7f821eba48034817ea2de0a7629b"
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.2/rulebook-linux-arm64"
      sha256 "3e1eb16976e24784373f585b346f54027f20937156bff051f22f56f19a881500"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.2/rulebook-linux-x64"
      sha256 "ce031950ccd9bb25610709b1399d7041fa342633a386244b6238515095135400"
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
