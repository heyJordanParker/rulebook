class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.13.3"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.3/rulebook-darwin-arm64"
      sha256 "3b170c2bef6d2b89b94330f9f13fdf1e717c933ecb3e5f5e7cae6b83e124a730"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.3/rulebook-darwin-x64"
      sha256 "83e98dd86d9aa52eae59d5ce28921a111d57e96eaae4a51d65f6271a9a136bf4"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.3/rulebook-linux-arm64"
      sha256 "3a23cf12e1df8f2cac86ed06d8b9d9fcf2feffcfed893733e4d1c636c6115086"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.3/rulebook-linux-x64"
      sha256 "14aa145e3079f5d6bbf8e62b298158dc389f1a90b2d8caf82f01488f9140e9f7"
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
