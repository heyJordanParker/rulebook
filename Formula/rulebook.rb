class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.13.6"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.6/rulebook-darwin-arm64"
      sha256 "09b930618229e7f3a2d20ea312f07a467faa4e2302da422edd890a48d2c622c3"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.6/rulebook-darwin-x64"
      sha256 "b80e719e0a4f8ffe42d4116e13131584c8996a8c2247a0bdcf59afe94035e3e0"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.6/rulebook-linux-arm64"
      sha256 "112e6d4635db38ce6758a7b8c09e1e78c7812ca2e510d43843765ce8d8512891"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.6/rulebook-linux-x64"
      sha256 "bbce5d2bc96e69f7e1c7576d631a2399fd3ae780686f14798c280c260ef29004"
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
