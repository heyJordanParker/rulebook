class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.18.4"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.4/rulebook-darwin-arm64"
      sha256 "9f4a3484418f89664d73973101202bd8c71a3e5d50908549820a40bda7d7b63c"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.4/rulebook-darwin-x64"
      sha256 "adb1d008ef257a83efb59b4b095fc19497b21c21ab538fc87733341467c6cfdb"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.4/rulebook-linux-arm64"
      sha256 "8516d008781183065b212eeb0eb1eb669f84f9e04f6170f37cff07f3f3f4bb88"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.4/rulebook-linux-x64"
      sha256 "3a864f01fcc7e0a1933d97e5a0800c66520bd9177280f43f1c501b3fbfda335f"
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
