class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.14.6"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.6/rulebook-darwin-arm64"
      sha256 "6a1a787d3d3dec2a32b8722b2e2aba02a750655f19bef35a6328165f938b8b9c"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.6/rulebook-darwin-x64"
      sha256 "98942265df1bf1163c22f956b957b58477086e5b99bac06ff9c84e690a2c2578"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.6/rulebook-linux-arm64"
      sha256 "321feab18c088d2474856f3a788b2c3eccf6d433bc0badcf9dd80e145a706c6a"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.6/rulebook-linux-x64"
      sha256 "2631ef09246f457c2f34bbca2aff16d2aeff8d0e33fe5a3280701363fa331943"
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
