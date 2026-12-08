class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.13.2"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.2/rulebook-darwin-arm64"
      sha256 "f708e1286d8084caf57b10add9fa8d2374244295de0a00035d1042571b7f05ff"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.2/rulebook-darwin-x64"
      sha256 "4cbcae599f30d0c4824399e5d7c046777629b55e66436876c7d928fa235b5ede"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.2/rulebook-linux-arm64"
      sha256 "426db34f3f4201f368bbf0f48b5f2431f755efaf47a9ad99fdb9f283134d44e9"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.2/rulebook-linux-x64"
      sha256 "b638de8e67f848044d623e753378d820aa5e4438d5697b19af5b97fe6f77a599"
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
