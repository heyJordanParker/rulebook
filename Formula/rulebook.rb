class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.13.1"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.1/rulebook-darwin-arm64"
      sha256 "d476023559980a414fbc36b0ea11bba4129289ff0272540f215ef3d8ee6e2a0f"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.1/rulebook-darwin-x64"
      sha256 "af6d229a33dfa096f3c6363f13392d0a23b7eb570eab881d8a5757e9cf3f6078"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.1/rulebook-linux-arm64"
      sha256 "f367839ca6d4b9202d0300c9a3a2811cc484cbeea0d78c2c5a2fe3e5782eec60"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.1/rulebook-linux-x64"
      sha256 "3921687cc5523f034c4480ec96cb0eaa7c7489764aef47661d68d14391e2e963"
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
