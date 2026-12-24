class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.19.1"
  license "MIT"

  on_macos do
    depends_on arch: :arm64
    url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.1/rulebook-darwin-arm64"
    sha256 "b13f8957b9df66de2cc3fe9560ac3646e4f74916fbd81e88c1436d1cca5edca4"
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.1/rulebook-linux-arm64"
      sha256 "c720f949868abc5e36b21774d1d61429c89736e4daa5c9348c0de47ec7b1aa93"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.1/rulebook-linux-x64"
      sha256 "ad1466abb79e66e1c683a4b749fa523ec2e17b62829fc16d39726f5e4592c9e1"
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
