class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.16.1"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.1/rulebook-darwin-arm64"
      sha256 "fcde6d5c5219d9f05c682ba52153273e7ee62502db97ec378a79650c43ff7694"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.1/rulebook-darwin-x64"
      sha256 "9932ea67f92f67139ef26b53e1cba7b8f818e81e7a86538ba6a412feb5dc6c99"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.1/rulebook-linux-arm64"
      sha256 "b49549f0550d5b933ed519aeda1d64f65520167b76d2f0860cf3069696272c08"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.1/rulebook-linux-x64"
      sha256 "ac57be18f684ce699a302c1a4e77e8c282e2ed390e5db88a9ed05f384b3a155f"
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
