class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.17.1"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.17.1/rulebook-darwin-arm64"
      sha256 "929f9b8fa0999cf46a69fd4d62f269cb163a150198a2b0566997610cfc42ec72"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.17.1/rulebook-darwin-x64"
      sha256 "78d80344329927e6ad230155c1434b46504d16bf204660021a455e251d9092ce"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.17.1/rulebook-linux-arm64"
      sha256 "b07fa966940c03a801d36a21d6fe63c8c1428ad78f55948ee0d3cba3608edeca"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.17.1/rulebook-linux-x64"
      sha256 "5bb15cda9076eeb783690e062689af6d5b68d351adbf4bd88fbdc5534e2d0e5e"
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
