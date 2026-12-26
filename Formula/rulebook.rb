class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.19.8"
  license "MIT"

  on_macos do
    depends_on arch: :arm64
    url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.8/rulebook-darwin-arm64"
    sha256 "ea0592fa938b44595163d52b9cab2a0da5f7653f6c7ec4eb9e3c6b64698bb937"
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.8/rulebook-linux-arm64"
      sha256 "93a6edee9aa6310f059aaa2e1ee4aa929448ad0c4ef3967307f07a84a9d03357"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.8/rulebook-linux-x64"
      sha256 "0c0bf0614ac35810ea65eaaa8f61d0c53056176c22cba64b8d4b4d8de669a5b4"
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
