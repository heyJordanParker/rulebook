class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.18.5"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.5/rulebook-darwin-arm64"
      sha256 "13a0a343fbfc57770c7040e34f94b0f814e5696033813a4e2c73ff2bc253538e"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.5/rulebook-darwin-x64"
      sha256 "c99d5ef3ad75897da5a1bd1c8a3215cc447cd12a0218cfd02736ae44ebb3c0ec"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.5/rulebook-linux-arm64"
      sha256 "d7e084b5287e481e3d2762806f85470ffde1251662421e2006c1253a3240ba56"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.5/rulebook-linux-x64"
      sha256 "a35732bf7f1dbc78dd17e46e8c2f8f949cd2bf04836a88e79fcc7245d5bb9c1e"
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
