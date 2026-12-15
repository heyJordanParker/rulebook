class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.16.0"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.0/rulebook-darwin-arm64"
      sha256 "94ee25952d98745bbfb81c1d9432752c666627ea8324fa2614cf535ece19292d"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.0/rulebook-darwin-x64"
      sha256 "76f46423cba16f98d079c52ce1410820f7b0c808e4ce68957deb2e3724d32a46"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.0/rulebook-linux-arm64"
      sha256 "15e185511c48ab39af677ad59f95f47f93c4555543fcfffdaed958fc9e4e23fa"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.0/rulebook-linux-x64"
      sha256 "8b04830d217e46b9e0b712c14a54883a3f2cbb9815d6faaabd3cbd022f045fd2"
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
