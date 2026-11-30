class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.12.0"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.12.0/rulebook-darwin-arm64"
      sha256 "cd8eeff19bd1e83f03146d64dbde8a87931e5493e22e150bb82c3f19e612f753"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.12.0/rulebook-darwin-x64"
      sha256 "07c6ad923e8caab153f43a411cc92d1ebf90ae1bf05f471a9297593caa2b4d5f"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.12.0/rulebook-linux-arm64"
      sha256 "04dabe1084ae11aa09976a2fe01096d802bd0a327e4e8aef0cd0244a073794b9"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.12.0/rulebook-linux-x64"
      sha256 "76455aa93f009a02fdc356dab223d9c64f3a53944574025f4cc202f1c87c967e"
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
